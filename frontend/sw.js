

const CACHE_VERSION = 'v4'; // Manifest kontrolü ile hibrit sistem
const CACHE_NAME = `inmapper-cache-${CACHE_VERSION}`;
const API_CACHE_NAME = `inmapper-api-${CACHE_VERSION}`;

// Build manifest (client'tan alınacak veya cache'den yüklenecek)
let buildManifest = null;
let manifestLoadPromise = null;

// Network status tracking (throttle için)
let lastNetworkStatus = true;
let lastStatusBroadcast = 0;

// Helper: Build manifest'i cache'den yükle
async function loadManifestFromCache() {
  if (buildManifest) return buildManifest;
  
  // Eğer zaten yükleme yapılıyorsa, aynı promise'i bekle
  if (manifestLoadPromise) return manifestLoadPromise;
  
  manifestLoadPromise = (async () => {
    try {
      // Cache'den manifest'i oku (tüm cache'lerde ara)
      const allCaches = await caches.keys();
      let cachedResponse = null;
      
      for (const cacheName of allCaches) {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        
        for (const request of keys) {
          if (request.url.includes('/api/build/manifest')) {
            cachedResponse = await cache.match(request);
            break;
          }
        }
        
        if (cachedResponse) break;
      }
      
      if (cachedResponse) {
        buildManifest = await cachedResponse.json();
        console.log('[SW] 📦 Build manifest cache\'den yüklendi:', Object.keys(buildManifest.files).length, 'dosya');
        return buildManifest;
      }
      
      console.log('[SW] ⚠️ Manifest cache\'de bulunamadı');
      return null;
    } catch (error) {
      console.error('[SW] Manifest yükleme hatası:', error);
      return null;
    } finally {
      manifestLoadPromise = null;
    }
  })();
  
  return manifestLoadPromise;
}

// Helper: Network status bildir (throttled)
function broadcastNetworkStatus(isOnline) {
  const now = Date.now();
  // Durum değişmediyse veya son broadcast'ten 2 saniye geçmediyse atla
  if (lastNetworkStatus === isOnline && (now - lastStatusBroadcast) < 2000) {
    return;
  }
  
  lastNetworkStatus = isOnline;
  lastStatusBroadcast = now;
  
  self.clients.matchAll().then(clients => {
    clients.forEach(client => {
      client.postMessage({ 
        type: 'NETWORK_STATUS',
        online: isOnline 
      });
    });
  });
}

// Helper: IndexedDB'den dosya al
async function getFromIndexedDB(path) {
  console.log('[SW] 🔍 IndexedDB sorgusu:', path);
  
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('inmapper_db', 2);
    
    request.onsuccess = () => {
      const db = request.result;
      
      try {
        const transaction = db.transaction(['assets_large'], 'readonly');
        const store = transaction.objectStore('assets_large');
        const index = store.index('path');
        const getRequest = index.get(path);
        
        getRequest.onsuccess = () => {
          const result = getRequest.result;
          
          if (result) {
            console.log('[SW] ✅ IndexedDB bulundu:', path, `(${(result.size/1024).toFixed(2)} KB)`);
            resolve(result.content || null);
          } else {
            console.log('[SW] ❌ IndexedDB\'de bulunamadı:', path);
            // Tüm path'leri logla
            const allRequest = store.getAll();
            allRequest.onsuccess = () => {
              console.log('[SW] 📋 Mevcut path\'ler:', allRequest.result.map(a => a.path));
            };
            resolve(null);
          }
        };
        
        getRequest.onerror = () => {
          console.error('[SW] IndexedDB get hatası:', getRequest.error);
          reject(getRequest.error);
        };
      } catch (error) {
        console.error('[SW] IndexedDB transaction hatası:', error);
        reject(error);
      }
    };
    
    request.onerror = () => {
      console.error('[SW] IndexedDB open hatası:', request.error);
      reject(request.error);
    };
  });
}

// Helper: Content-Type belirle
function getContentType(path) {
  const ext = path.split('.').pop().toLowerCase();
  const types = {
    'css': 'text/css',
    'js': 'application/javascript',
    'json': 'application/json',
    'svg': 'image/svg+xml',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'html': 'text/html'
  };
  return types[ext] || 'text/plain';
}

// Network First Strategy - Tüm istekler için
async function networkFirst(request) {
  const urlObj = new URL(request.url);
  
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      // Network başarılı - online durumunu bildir (throttled)
      broadcastNetworkStatus(true);
      
      let shouldCache = true;
      
      // Backend static dosyaları için özel kontrol
      if (urlObj.pathname.startsWith('/static/')) {
        // Manifest yoksa cache'den yükle
        if (!buildManifest) {
          await loadManifestFromCache();
        }
        
        if (!buildManifest) {
          console.log(`[SW] ⚠️ Manifest yok - backend dosyası cache'lenmedi: ${urlObj.pathname}`);
          shouldCache = false;
        } else {
          // Hash'li path'ten original path'i bul
          const hashedPath = urlObj.pathname.replace('/static', '');
          
          // Manifest'te ters lookup yap (hashed → original)
          let fileInfo = null;
          let originalPath = null;
          
          for (const [origPath, info] of Object.entries(buildManifest.files)) {
            if (info.hashed === hashedPath) {
              originalPath = origPath;
              fileInfo = info;
              break;
            }
          }
          
          if (fileInfo && fileInfo.size > 100 * 1024) {
            console.log(`[SW] 🚫 Büyük dosya (${(fileInfo.size/1024).toFixed(2)} KB) - Cache API atlandı, IndexedDB kullanılmalı: ${originalPath}`);
            shouldCache = false;
          } else if (fileInfo) {
            console.log(`[SW] ✅ Küçük dosya (${(fileInfo.size/1024).toFixed(2)} KB) - Cache API'ye ekleniyor: ${originalPath}`);
          } else {
            console.log(`[SW] ⚠️ Manifest'te bulunamadı: ${hashedPath}`);
          }
        }
      }
      
      if (shouldCache) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, networkResponse.clone());
      }
    }
    return networkResponse;
  } catch (error) {
    // Network hatası - offline olabilir, client'a bildir
    console.log('[SW] ❌ Network hatası - offline mod:', request.url);
    
    // Client'lara offline durumunu bildir (throttled)
    broadcastNetworkStatus(false);
    
    // Cache'den dön
    let cachedResponse = await caches.match(request);
    
    // Cache'de yoksa ve manifest varsa, hash'li URL'i dene
    if (!cachedResponse) {
      // Manifest yoksa cache'den yükle
      if (!buildManifest) {
        await loadManifestFromCache();
      }
      
      if (!buildManifest) {
        console.log('[SW] 🚫 Manifest yok - URL mapping yapılamıyor');
      } else {
        const url = new URL(request.url);
        
        // Backend static dosyası mı?
        if (url.pathname.startsWith('/static/')) {
          // İstek hash'li mi yoksa original path mi?
          const requestedPath = url.pathname.replace('/static', '');
          
          // Önce direkt bakıyoruz (original path ile istek geldiyse)
          let fileInfo = buildManifest.files[requestedPath];
          let originalPath = requestedPath;
          
          // Bulunamadıysa, hash'li path olabilir, ters lookup yap
          if (!fileInfo) {
            for (const [origPath, info] of Object.entries(buildManifest.files)) {
              if (info.hashed === requestedPath) {
                originalPath = origPath;
                fileInfo = info;
                break;
              }
            }
          }
          
          if (fileInfo && fileInfo.hashed) {
            // Hash'li URL'i oluştur
            const hashedUrl = `${url.origin}/static${fileInfo.hashed}`;
            console.log(`[SW] 🔄 URL mapping: ${requestedPath} → original: ${originalPath}`);
            
            // Hash'li URL ile cache'den dene
            cachedResponse = await caches.match(hashedUrl);
            
            if (cachedResponse) {
              console.log('[SW] ✅ Hash\'li URL cache\'de bulundu!');
            } else {
              console.log('[SW] ⚠️ Cache\'de yok, IndexedDB deneniyor...', hashedUrl);
              
              // Cache'de yoksa IndexedDB'den dene (büyük dosyalar için)
              try {
                const idbData = await getFromIndexedDB(originalPath);
                if (idbData) {
                  console.log('[SW] 📦 IndexedDB\'den bulundu:', originalPath);
                  const contentType = getContentType(originalPath);
                  cachedResponse = new Response(idbData, {
                    headers: { 'Content-Type': contentType }
                  });
                }
              } catch (idbError) {
                console.log('[SW] IndexedDB hatası:', idbError.message);
              }
            }
          } else {
            console.log('[SW] ⚠️ Manifest\'te dosya bulunamadı:', requestedPath);
            console.log('[SW] Manifest keys:', Object.keys(buildManifest.files).slice(0, 5));
          }
        }
      }
    }
    
    if (cachedResponse) {
      console.log('[SW] ✅ Offline: cache\'den döndü:', request.url);
      return cachedResponse;
    }
    
    console.log('[SW] ❌ Offline: cache\'de yok:', request.url);
    return new Response(JSON.stringify({ error: 'Offline', cached: false }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}


// ============================================
// Service Worker Lifecycle Events
// ============================================

// Install Event - Frontend dosyalarını precache'le
self.addEventListener('install', (event) => {
  console.log('[SW] Installing...');
  
  // Frontend kritik dosyalarını precache'le
  const FRONTEND_FILES = [
    '/',
    '/index.html',
    '/js/config.js',
    '/js/utils.js',
    '/js/storage/local-storage-manager.js',
    '/js/storage/indexed-db-manager.js',
    '/js/storage/auto-cache-manager.js'
  ];
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Precaching frontend dosyaları...');
        return cache.addAll(FRONTEND_FILES);
      })
      .then(() => {
        console.log('[SW] ✅ Frontend dosyaları cache\'lendi');
        return self.skipWaiting();
      })
      .catch(error => {
        console.error('[SW] Precache hatası:', error);
        self.skipWaiting(); // Hata olsa bile devam et
      })
  );
});

// Activate Event - Eski cache'leri temizle
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating...');
  
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(name => {
              // Eski versiyonları sil
              return name.startsWith('inmapper-') && 
                     name !== CACHE_NAME && 
                     name !== API_CACHE_NAME;
            })
            .map(name => {
              console.log('[SW] Deleting old cache:', name);
              return caches.delete(name);
            })
        );
      })
      .then(async () => {
        // Manifest'i cache'den yükle (offline mod için hazır olsun)
        await loadManifestFromCache();
        console.log('[SW] Activation complete');
        return self.clients.claim();
      })
  );
});

// Fetch Event - Tüm GET istekleri için network-first strateji
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = request.url;

  // Chrome extension veya non-http isteklerini atla
  if (!url.startsWith('http')) {
    return;
  }

  // Sadece GET isteklerini cache'le
  if (request.method !== 'GET') {
    return;
  }

  // Network-first strateji uygula
  event.respondWith(networkFirst(request));
});

// ============================================
// Message Event - Client iletişimi
// ============================================

self.addEventListener('message', (event) => {
  const { type, payload } = event.data || {};

  switch (type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;

    case 'CACHE_URLS':
      // Belirli URL'leri cache'le (pre-caching) + manifest'i kaydet
      if (payload && payload.urls) {
        console.log(`[SW] ${payload.urls.length} dosya cache'lenecek...`);
        
        // Manifest'i kaydet (offline URL mapping için)
        if (payload.manifest) {
          buildManifest = payload.manifest;
          console.log('[SW] ✅ Build manifest yüklendi');
          console.log('[SW] Manifest dosya sayısı:', Object.keys(buildManifest.files).length);
          console.log('[SW] Build time:', buildManifest.buildTime);
          
          // Büyük dosyaları filtrele (sadece küçük dosyalar cache'lenmeli)
          const LARGE_FILE_THRESHOLD = 100 * 1024; // 100 KB
          const filteredUrls = payload.urls.filter(url => {
            // URL'den original path'i çıkar
            const urlObj = new URL(url);
            const hashedPath = urlObj.pathname.replace('/static', '');
            
            // Manifest'ten dosyayı bul
            const fileEntry = Object.entries(buildManifest.files).find(([_, info]) => info.hashed === hashedPath);
            
            if (fileEntry) {
              const [originalPath, fileInfo] = fileEntry;
              if (fileInfo.size > LARGE_FILE_THRESHOLD) {
                console.log(`[SW] 🚫 Büyük dosya filtrelendi (${(fileInfo.size/1024).toFixed(2)} KB): ${originalPath}`);
                return false;
              }
            }
            
            return true;
          });
          
          console.log(`[SW] Cache filtresi: ${payload.urls.length} toplam → ${filteredUrls.length} küçük dosya`);
          payload.urls = filteredUrls;
        } else {
          console.warn('[SW] ⚠️ Manifest payload\'da yok!');
        }
        
        event.waitUntil(
          caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(payload.urls);
          }).then(() => {
            console.log(`[SW] ✅ ${payload.urls.length} dosya cache'lendi`);
            // Client'a başarı mesajı gönder
            self.clients.matchAll().then(clients => {
              clients.forEach(client => {
                client.postMessage({ 
                  type: 'CACHE_COMPLETE',
                  count: payload.urls.length 
                });
              });
            });
          }).catch(error => {
            console.error('[SW] Cache hatası:', error);
          })
        );
      }
      break;

    case 'CLEAR_CACHE':
      // Cache'i temizle - tüm inmapper cache'leri
      event.waitUntil(
        caches.keys().then(names => {
          console.log('[SW] Cache temizleniyor...', names);
          return Promise.all(
            names.map(name => {
              if (name.startsWith('inmapper-')) {
                console.log('[SW] Siliniyor:', name);
                return caches.delete(name);
              }
            })
          );
        }).then(() => {
          console.log('[SW] Tüm cache temizlendi');
          // Client'a temizleme tamamlandı mesajı gönder
          self.clients.matchAll().then(clients => {
            clients.forEach(client => {
              client.postMessage({ type: 'CACHE_CLEARED' });
            });
          });
        })
      );
      break;

    case 'GET_CACHE_SIZE':
      // Cache boyutunu hesapla ve gönder
      getCacheSize().then(size => {
        event.ports[0]?.postMessage({ type: 'CACHE_SIZE', size });
      });
      break;

    case 'CACHE_VENUE':
      // Venue dosyalarını cache'le
      if (payload && payload.venueId) {
        cacheVenueAssets(payload.venueId, payload.assets);
      }
      break;
  }
});

// ============================================
// Background Sync (eğer destekleniyorsa)
// ============================================

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(syncData());
  }
});

async function syncData() {
  // Offline'da yapılan değişiklikleri senkronize et
  console.log('[SW] Background sync triggered');
  
  // Client'lara sync tamamlandı mesajı gönder
  const clients = await self.clients.matchAll();
  clients.forEach(client => {
    client.postMessage({ type: 'SYNC_COMPLETE' });
  });
}

// ============================================
// Utility Functions
// ============================================

async function getCacheSize() {
  let totalSize = 0;
  const cacheNames = await caches.keys();
  
  for (const name of cacheNames) {
    if (name.startsWith('inmapper-')) {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      
      for (const request of requests) {
        const response = await cache.match(request);
        if (response) {
          const blob = await response.clone().blob();
          totalSize += blob.size;
        }
      }
    }
  }
  
  return totalSize;
}

async function cacheVenueAssets(venueId, assets) {
  console.log(`[SW] Caching venue assets: ${venueId}`);
  
  const cache = await caches.open(CACHE_NAME);
  
  for (const asset of assets) {
    try {
      const response = await fetch(asset.url);
      if (response.ok) {
        await cache.put(asset.url, response);
        console.log(`[SW] Cached: ${asset.path}`);
      }
    } catch (error) {
      console.error(`[SW] Failed to cache: ${asset.path}`, error);
    }
  }
}

// ============================================
// Push Notifications (opsiyonel)
// ============================================

self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  
  const options = {
    body: data.body || 'Yeni güncelleme mevcut',
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/badge-72.png',
    data: data.url || '/'
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'Inmapper', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  event.waitUntil(
    self.clients.openWindow(event.notification.data)
  );
});

console.log('[SW] Service Worker loaded');

