/**
 * INMAPPER PWA - Configuration
 */

const CONFIG = {
  // API Configuration
  API_BASE_URL: 'http://localhost:3001/api',
  
  // App Info
  APP_VERSION: '1.0.0',
  APP_NAME: 'Inmapper PWA',
  
  // Storage Keys
  STORAGE_KEYS: {
    CURRENT_VENUE: 'inmapper_current_venue',
    USER_PREFERENCES: 'inmapper_preferences',
    LAST_SYNC: 'inmapper_last_sync',
    FILE_VERSIONS: 'inmapper_file_versions',
    OFFLINE_MODE: 'inmapper_offline_mode'
  },
  
  // IndexedDB Configuration
  IDB: {
    NAME: 'inmapper_db',
    VERSION: 2, // Şema değişti (ASSETS_LARGE eklendi)
    STORES: {
      ASSETS_LARGE: 'assets_large', // Büyük dosyalar (>100KB)
      VENUES: 'venues',
      FLOORS: 'floors',
      POIS: 'pois',
      VERSIONS: 'versions',
      CACHE_META: 'cache_meta'
    }
  },
  
  // Cache Configuration
  CACHE: {
    NAME: 'inmapper-cache-v1',
    // Öncelik sıralaması
    PRIORITY: {
      CRITICAL: 'critical',  // Uygulama çalışması için zorunlu
      HIGH: 'high',          // Hızlı yükleme için önemli
      NORMAL: 'normal',      // Standart içerik
      LOW: 'low'             // Lazy load edilebilir
    },
    // Dosya tipleri için cache stratejileri
    STRATEGIES: {
      css: 'cache-first',
      js: 'cache-first',
      json: 'stale-while-revalidate',
      svg: 'cache-first',
      png: 'cache-first',
      jpg: 'cache-first',
      api: 'network-first'
    },
    // Maximum cache boyutları (bytes)
    MAX_SIZE: {
      TOTAL: 100 * 1024 * 1024,  // 100 MB
      PER_VENUE: 20 * 1024 * 1024 // 20 MB per venue
    }
  },
  
  // Sync Configuration  
  SYNC: {
    // Otomatik senkronizasyon aralığı (ms)
    AUTO_INTERVAL: 10 * 1000, // 10 saniye (test için)
    // Retry sayısı
    MAX_RETRIES: 3,
    // Retry aralığı (ms)
    RETRY_DELAY: 5000
  },
  
  // UI Configuration
  UI: {
    // Loading mesajları
    LOADING_MESSAGES: {
      INIT: 'Uygulama başlatılıyor...',
      CHECKING_UPDATES: 'Güncellemeler kontrol ediliyor...',
      DOWNLOADING: 'İçerik indiriliyor...',
      LOADING_VENUE: 'Mekan yükleniyor...',
      SYNCING: 'Senkronize ediliyor...'
    },
    // Toast süreleri (ms)
    TOAST_DURATION: 3000,
    // Debounce süreleri (ms)
    DEBOUNCE: {
      SEARCH: 300,
      RESIZE: 150
    }
  },
  
  // Default venue (ilk açılış için)
  DEFAULT_VENUE: 'zorlucenter'
};

// Freeze to prevent modifications
Object.freeze(CONFIG);
Object.freeze(CONFIG.STORAGE_KEYS);
Object.freeze(CONFIG.IDB);
Object.freeze(CONFIG.IDB.STORES);
Object.freeze(CONFIG.CACHE);
Object.freeze(CONFIG.CACHE.PRIORITY);
Object.freeze(CONFIG.CACHE.STRATEGIES);
Object.freeze(CONFIG.SYNC);
Object.freeze(CONFIG.UI);

