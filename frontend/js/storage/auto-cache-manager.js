/**
 * INMAPPER PWA - Auto Cache Manager
 * Build manifest kullanarak hash-based cache busting yapar
 * Dosya formatı: app.css → app.a1b2c3d4.css
 */

const AutoCacheManager = {
  // Build manifest (backend'den alınır)
  buildManifest: null,
  
  /**
   * Build manifest kullanarak tüm dosyaları cache'le
   * Büyük dosyalar (>100KB) → IndexedDB
   * Küçük dosyalar (<100KB) → Sadece Cache API
   */
  async cacheAllResources(progressCallback = null) {
    if (!this.buildManifest) {
      console.warn('[AutoCache] Manifest yok - cache atlandı');
      return { total: 0, cached: 0 };
    }
    
    const files = Object.entries(this.buildManifest.files);
    const total = files.length;
    let completed = 0;
    let cached = 0;
    const LARGE_FILE_THRESHOLD = 100 * 1024; // 100 KB
    
    for (const [originalPath, fileInfo] of files) {
      try {
        // Hash'li URL'den indir
        const hashedUrl = `${CONFIG.API_BASE_URL.replace('/api', '')}/static${fileInfo.hashed}`;
        
        const response = await fetch(hashedUrl);
        if (!response.ok) {
          Utils.log(`İndirilemedi: ${originalPath}`, 'warning');
          continue;
        }
        
        const content = await response.text();
        const contentSize = new Blob([content]).size;
        
        // Büyük dosyalar için IndexedDB'ye de kaydet
        if (contentSize >= LARGE_FILE_THRESHOLD) {
          console.log(`[AutoCache] 📦 Büyük dosya (${Utils.formatBytes(contentSize)}) → IndexedDB: ${originalPath}`);
          
          await IndexedDBManager.saveAsset({
            id: Utils.simpleHash(originalPath),
            path: originalPath,
            hashedPath: fileInfo.hashed,
            type: originalPath.split('.').pop(),
            content: content,
            hash: fileInfo.hash,
            size: contentSize,
            _cachedAt: Date.now()
          });
        } else {
          console.log(`[AutoCache] ⚡ Küçük dosya (${Utils.formatBytes(contentSize)}) → Cache API: ${originalPath}`);
        }
        
        // Hash'i LocalStorage'da sakla
        LocalStorageManager.set(`hash_${originalPath}`, fileInfo.hash);
        
        cached++;
        Utils.log(`Cache'lendi: ${originalPath}`, 'success');
        
        completed++;
        if (progressCallback) {
          progressCallback(Math.floor((completed / total) * 100), originalPath);
        }
        
      } catch (error) {
        Utils.log(`Hata: ${originalPath} - ${error.message}`, 'error');
      }
    }
    
    // Build time'ı kaydet
    LocalStorageManager.set('last_build_time', this.buildManifest.buildTime);
    
    Utils.log(`Toplam: ${total}, Cache'lenen: ${cached}`, 'info');
    return { total, cached };
  },

  /**
   * Build manifest ile güncelleme kontrolü yap
   */
  async checkForUpdates() {
    if (!Utils.isOnline()) {
      Utils.log('Çevrimdışı - güncelleme kontrolü atlandı', 'warning');
      return { hasUpdates: false, updates: [] };
    }
    
    console.log('[AutoCache] Güncelleme kontrolü başlıyor...');
    
    // 1. Güncel manifest'i al
    const oldBuildTime = this.buildManifest?.buildTime;
    await this.loadBuildManifest();
    
    if (!this.buildManifest) {
      console.warn('[AutoCache] Manifest yok - kontrol atlandı');
      return { hasUpdates: false, updates: [] };
    }
    
    // Build time değişmediyse güncelleme yok
    if (oldBuildTime === this.buildManifest.buildTime) {
      console.log('[AutoCache] Build değişmedi');
      return { hasUpdates: false, updates: [] };
    }
    
    console.log('[AutoCache] Yeni build tespit edildi:', this.buildManifest.buildTime);
    
    // 2. Her dosya için hash karşılaştırması yap
    const updates = [];
    
    for (const [originalPath, fileInfo] of Object.entries(this.buildManifest.files)) {
      // Local cache'deki hash
      const cacheKey = `hash_${originalPath}`;
      const cachedHash = LocalStorageManager.get(cacheKey);
      
      console.log(`[AutoCache] ${originalPath}: cached=${cachedHash}, server=${fileInfo.hash}`);
      
      // Hash farklıysa güncelleme var
      if (cachedHash !== fileInfo.hash) {
        // Hash'li URL'den yeni dosyayı indir
        const hashedUrl = `${CONFIG.API_BASE_URL.replace('/api', '')}/static${fileInfo.hashed}`;
        
        try {
          const response = await fetch(hashedUrl, { cache: 'no-store' });
          if (response.ok) {
            const content = await response.text();
            
            updates.push({
              originalPath,
              hashedPath: fileInfo.hashed,
              url: hashedUrl,
              type: originalPath.split('.').pop(),
              oldHash: cachedHash,
              newHash: fileInfo.hash,
              content,
              size: fileInfo.size
            });
            
            Utils.log(`Değişiklik: ${originalPath} (${cachedHash || 'yeni'} → ${fileInfo.hash})`, 'info');
          }
        } catch (error) {
          console.warn(`[AutoCache] İndirme hatası: ${hashedUrl}`, error.message);
        }
      }
    }
    
    if (updates.length > 0) {
      Utils.log(`${updates.length} dosya güncelleme bekliyor`, 'info');
    } else {
      console.log('[AutoCache] Tüm dosyalar güncel');
    }
    
    return { hasUpdates: updates.length > 0, updates };
  },

  /**
   * Güncellemeleri uygula
   */
  async applyUpdates(updates) {
    let successCount = 0;
    
    // Service Worker cache'ini önce temizle
    if ('caches' in window) {
      try {
        const cacheNames = await caches.keys();
        for (const cacheName of cacheNames) {
          if (cacheName.includes('inmapper')) {
            await caches.delete(cacheName);
            console.log(`[AutoCache] Cache silindi: ${cacheName}`);
          }
        }
      } catch (e) {
        console.warn('[AutoCache] Cache silme hatası:', e);
      }
    }
    
    // Her update için hash'i LocalStorage'a kaydet
    for (const update of updates) {
      try {
        const cacheKey = `hash_${update.originalPath}`;
        LocalStorageManager.set(cacheKey, update.newHash);
        successCount++;
        console.log(`[AutoCache] Hash kaydedildi: ${update.originalPath} → ${update.newHash}`);
      } catch (e) {
        console.warn(`[AutoCache] Hash kaydetme hatası: ${update.originalPath}`, e);
      }
    }
    
    // Build time'ı kaydet
    if (this.buildManifest) {
      LocalStorageManager.set('last_build_time', this.buildManifest.buildTime);
    }
    
    Utils.log(`${successCount}/${updates.length} güncelleme uygulandı`, 'success');
    
    return successCount;
  },

  /**
   * Build manifest'i backend'den al
   */
  async loadBuildManifest() {
    try {
      const response = await fetch(`${CONFIG.API_BASE_URL}/build/manifest`, {
        cache: 'no-store'
      });
      
      if (!response.ok) {
        console.warn('[AutoCache] Build manifest alınamadı - hash\'siz mod');
        return null;
      }
      
      this.buildManifest = await response.json();
      Utils.log(`Build manifest yüklendi (${Object.keys(this.buildManifest.files).length} dosya)`, 'success');
      console.log('[AutoCache] Build time:', this.buildManifest.buildTime);
      
      return this.buildManifest;
    } catch (error) {
      console.warn('[AutoCache] Manifest yükleme hatası:', error.message);
      return null;
    }
  },

  /**
   * Original path'den hash'li URL'i al
   * Örnek: /css/app.css → /css/app.a1b2c3d4.css
   */
  getHashedUrl(originalPath) {
    if (!this.buildManifest || !this.buildManifest.files) {
      return null;
    }
    
    // Manifest'te ara
    const fileInfo = this.buildManifest.files[originalPath];
    if (fileInfo) {
      return {
        hashedPath: fileInfo.hashed,
        hash: fileInfo.hash,
        size: fileInfo.size
      };
    }
    
    return null;
  },

  /**
   * Otomatik başlat - sayfa yüklendiğinde çağır
   */
  async init() {
    Utils.log('Auto Cache Manager başlatılıyor...', 'info');
    
    // 1. Build manifest'i yükle
    await this.loadBuildManifest();
    
    if (!this.buildManifest) {
      console.warn('[AutoCache] Manifest yok - hash kontrolü devre dışı');
      return;
    }
    
    // 2. İlk yükleme kontrolü
    const lastBuildTime = LocalStorageManager.get('last_build_time');
    const cacheCompleted = LocalStorageManager.get('cache_completed');
    const needsCache = !cacheCompleted || lastBuildTime !== this.buildManifest.buildTime;
    
    if (needsCache) {
      console.log('[AutoCache] İlk yükleme veya yeni build - dosyalar pre-cache\'leniyor...');
      
      // Dosyaları büyüklüğe göre ayır: Cache API vs IndexedDB
      const LARGE_FILE_THRESHOLD = 100 * 1024; // 100 KB
      const smallFiles = []; // Cache API
      const largeFiles = []; // IndexedDB
      
      for (const [originalPath, fileInfo] of Object.entries(this.buildManifest.files)) {
        const hashedUrl = `${CONFIG.API_BASE_URL.replace('/api', '')}/static${fileInfo.hashed}`;
        
        if (fileInfo.size > LARGE_FILE_THRESHOLD) {
          largeFiles.push({ originalPath, fileInfo, hashedUrl });
          console.log(`[AutoCache] 📦 Büyük dosya (${Utils.formatBytes(fileInfo.size)}): ${originalPath}`);
        } else {
          smallFiles.push({ originalPath, fileInfo, hashedUrl });
          console.log(`[AutoCache] ⚡ Küçük dosya (${Utils.formatBytes(fileInfo.size)}): ${originalPath}`);
        }
        
        // Hash'i LocalStorage'a kaydet
        LocalStorageManager.set(`hash_${originalPath}`, fileInfo.hash);
      }
      
      // Büyük dosyaları IndexedDB'ye kaydet
      const cacheLargeFiles = async () => {
        console.log(`[AutoCache] 📦 ${largeFiles.length} büyük dosya IndexedDB'ye kaydediliyor...`);
        for (const file of largeFiles) {
          try {
            // Büyük dosyayı indir (cache bypass)
            const response = await fetch(file.hashedUrl, { cache: 'no-store' });
            
            if (!response.ok) {
              console.error(`[AutoCache] ❌ İndirme başarısız: ${file.originalPath} (${response.status})`);
              continue;
            }
            
            const content = await response.text();
            
            await IndexedDBManager.saveAsset({
              path: file.originalPath,
              hash: file.fileInfo.hash,
              size: file.fileInfo.size,
              type: file.originalPath.split('.').pop(),
              content: content
            });
            
            console.log(`[AutoCache] ✅ IndexedDB: ${file.originalPath} kaydedildi (${(file.fileInfo.size/1024).toFixed(2)} KB)`);
          } catch (error) {
            console.error(`[AutoCache] ❌ IndexedDB hatası: ${file.originalPath}`, error);
          }
        }
        console.log(`[AutoCache] 📦 Büyük dosya cache işlemi tamamlandı`);
      };
      
      // Service Worker'a küçük dosyaları + manifest'i gönder
      const sendManifestToSW = async () => {
        // SW'nin hazır olmasını bekle
        await navigator.serviceWorker.ready;
        
        // Controller yoksa, SW yeni yüklendi, sayfa yenilenmeli
        if (!navigator.serviceWorker.controller) {
          console.log('[AutoCache] ⚠️ İlk yükleme - sayfa yenileniyor...');
          // Build time kaydet ama cache_completed KAYDETME
          LocalStorageManager.set('last_build_time', this.buildManifest.buildTime);
          setTimeout(() => {
            window.location.reload();
          }, 100);
          return;
        }
        
        // Küçük dosyaları SW'ye gönder
        const smallFileUrls = smallFiles.map(f => f.hashedUrl);
        
        navigator.serviceWorker.controller.postMessage({
          type: 'CACHE_URLS',
          payload: { 
            urls: smallFileUrls,
            manifest: this.buildManifest
          }
        });
        console.log(`[AutoCache] ✅ ${smallFileUrls.length} küçük dosya + manifest Service Worker'a gönderildi`);
        
        // Büyük dosyaları IndexedDB'ye kaydet
        await cacheLargeFiles();
        
        // Cache tamamlandı işareti
        LocalStorageManager.set('cache_completed', 'true');
      };
      
      sendManifestToSW();
      
      LocalStorageManager.set('last_build_time', this.buildManifest.buildTime);
      console.log(`[AutoCache] ${Object.keys(this.buildManifest.files).length} dosya hash'i kaydedildi`);
    }
    
    Utils.log('Auto Cache Manager hazır', 'success');
  }
};
