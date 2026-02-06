/**
 * INMAPPER PWA - IndexedDB Manager
 * Büyük verileri (SVG, JSON) ve offline verilerini yönetir
 */

const IndexedDBManager = {
  db: null,

  /**
   * Veritabanını başlat
   */
  async init() {
    if (this.db) return this.db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(CONFIG.IDB.NAME, CONFIG.IDB.VERSION);

      request.onerror = () => {
        Utils.log('IndexedDB açma hatası', 'error');
        reject(request.error);
      };

      request.onsuccess = () => {
        this.db = request.result;
        Utils.log('IndexedDB bağlantısı kuruldu', 'success');
        resolve(this.db);
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Venues store
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.VENUES)) {
          const venueStore = db.createObjectStore(CONFIG.IDB.STORES.VENUES, { keyPath: 'id' });
          venueStore.createIndex('name', 'name', { unique: false });
          venueStore.createIndex('city', 'city', { unique: false });
        }

        // Assets Large store (SVG, büyük JSON dosyaları)
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.ASSETS_LARGE)) {
          const assetStore = db.createObjectStore(CONFIG.IDB.STORES.ASSETS_LARGE, { keyPath: 'id' });
          assetStore.createIndex('type', 'type', { unique: false });
          assetStore.createIndex('path', 'path', { unique: true });
          assetStore.createIndex('hash', 'hash', { unique: false });
        }

        // Floors store
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.FLOORS)) {
          const floorStore = db.createObjectStore(CONFIG.IDB.STORES.FLOORS, { keyPath: 'id' });
          floorStore.createIndex('venueId', 'venueId', { unique: false });
        }

        // POIs store
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.POIS)) {
          const poiStore = db.createObjectStore(CONFIG.IDB.STORES.POIS, { keyPath: 'id' });
          poiStore.createIndex('venueId', 'venueId', { unique: false });
          poiStore.createIndex('floorId', 'floorId', { unique: false });
          poiStore.createIndex('category', 'category', { unique: false });
        }

        // Versions store
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.VERSIONS)) {
          db.createObjectStore(CONFIG.IDB.STORES.VERSIONS, { keyPath: 'path' });
        }

        // Cache metadata store
        if (!db.objectStoreNames.contains(CONFIG.IDB.STORES.CACHE_META)) {
          const cacheStore = db.createObjectStore(CONFIG.IDB.STORES.CACHE_META, { keyPath: 'key' });
          cacheStore.createIndex('type', 'type', { unique: false });
          cacheStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        Utils.log('IndexedDB şeması oluşturuldu', 'success');
      };
    });
  },

  /**
   * Generic put operation
   */
  async put(storeName, data) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.put(data);
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  /**
   * Generic get operation
   */
  async get(storeName, key) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  /**
   * Generic getAll operation
   */
  async getAll(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.getAll();
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  /**
   * Generic delete operation
   */
  async delete(storeName, key) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.delete(key);
      
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  },

  /**
   * Generic clear operation
   */
  async clear(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.clear();
      
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  },

  /**
   * Index ile sorgula
   */
  async getByIndex(storeName, indexName, value) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const index = store.index(indexName);
      const request = index.getAll(value);
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  // ============================================
  // Venue Operations
  // ============================================

  async saveVenue(venue) {
    venue._savedAt = Date.now();
    return this.put(CONFIG.IDB.STORES.VENUES, venue);
  },

  async getVenue(venueId) {
    return this.get(CONFIG.IDB.STORES.VENUES, venueId);
  },

  async getAllVenues() {
    return this.getAll(CONFIG.IDB.STORES.VENUES);
  },

  // ============================================
  // Asset Operations (SVG, büyük dosyalar)
  // ============================================

  async saveAsset(asset) {
    // ID yoksa path'ten oluştur
    if (!asset.id) {
      asset.id = asset.path.replace(/[^a-zA-Z0-9]/g, '_');
    }
    asset._savedAt = Date.now();
    return this.put(CONFIG.IDB.STORES.ASSETS_LARGE, asset);
  },

  async getAsset(assetId) {
    return this.get(CONFIG.IDB.STORES.ASSETS_LARGE, assetId);
  },

  async getAssetByPath(path) {
    return this.getByIndex(CONFIG.IDB.STORES.ASSETS_LARGE, 'path', path);
  },

  async getAssetsByVenue(venueId) {
    return this.getByIndex(CONFIG.IDB.STORES.ASSETS, 'venue', venueId);
  },

  async getAssetsByType(type) {
    return this.getByIndex(CONFIG.IDB.STORES.ASSETS, 'type', type);
  },

  // ============================================
  // Floor Operations
  // ============================================

  async saveFloor(floor) {
    floor._savedAt = Date.now();
    return this.put(CONFIG.IDB.STORES.FLOORS, floor);
  },

  async getFloor(floorId) {
    return this.get(CONFIG.IDB.STORES.FLOORS, floorId);
  },

  async getFloorsByVenue(venueId) {
    return this.getByIndex(CONFIG.IDB.STORES.FLOORS, 'venueId', venueId);
  },

  // ============================================
  // POI Operations
  // ============================================

  async savePOI(poi) {
    poi._savedAt = Date.now();
    return this.put(CONFIG.IDB.STORES.POIS, poi);
  },

  async savePOIs(pois, venueId) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(CONFIG.IDB.STORES.POIS, 'readwrite');
      const store = tx.objectStore(CONFIG.IDB.STORES.POIS);
      
      pois.forEach(poi => {
        poi.venueId = venueId;
        poi._savedAt = Date.now();
        store.put(poi);
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getPOI(poiId) {
    return this.get(CONFIG.IDB.STORES.POIS, poiId);
  },

  async getPOIsByVenue(venueId) {
    return this.getByIndex(CONFIG.IDB.STORES.POIS, 'venueId', venueId);
  },

  async getPOIsByFloor(floorId) {
    return this.getByIndex(CONFIG.IDB.STORES.POIS, 'floorId', floorId);
  },

  async searchPOIs(venueId, query) {
    const pois = await this.getPOIsByVenue(venueId);
    const lowerQuery = query.toLowerCase();
    
    return pois.filter(poi => 
      poi.title?.toLowerCase().includes(lowerQuery) ||
      poi.subtitle?.toLowerCase().includes(lowerQuery) ||
      poi.category?.toLowerCase().includes(lowerQuery)
    );
  },

  // ============================================
  // Version Operations
  // ============================================

  async saveVersion(path, version, metadata = {}) {
    return this.put(CONFIG.IDB.STORES.VERSIONS, {
      path,
      version,
      ...metadata,
      _savedAt: Date.now()
    });
  },

  async getVersion(path) {
    return this.get(CONFIG.IDB.STORES.VERSIONS, path);
  },

  async getAllVersions() {
    const versions = await this.getAll(CONFIG.IDB.STORES.VERSIONS);
    return versions.reduce((acc, v) => {
      acc[v.path] = v.version;
      return acc;
    }, {});
  },

  // ============================================
  // Cache Metadata Operations
  // ============================================

  async saveCacheMeta(key, data) {
    return this.put(CONFIG.IDB.STORES.CACHE_META, {
      key,
      ...data,
      timestamp: Date.now()
    });
  },

  async getCacheMeta(key) {
    return this.get(CONFIG.IDB.STORES.CACHE_META, key);
  },

  // ============================================
  // Storage Info
  // ============================================

  async getStorageInfo() {
    await this.init();
    const stores = Object.values(CONFIG.IDB.STORES);
    const info = {
      stores: {},
      totalItems: 0
    };

    for (const storeName of stores) {
      const items = await this.getAll(storeName);
      info.stores[storeName] = {
        count: items.length,
        estimatedSize: new Blob([JSON.stringify(items)]).size
      };
      info.totalItems += items.length;
    }

    // Tahmini toplam boyut
    info.totalSize = Object.values(info.stores).reduce((sum, s) => sum + s.estimatedSize, 0);
    info.totalSizeFormatted = Utils.formatBytes(info.totalSize);

    return info;
  },

  /**
   * Tüm veritabanını temizle
   */
  async clearAll() {
    const stores = Object.values(CONFIG.IDB.STORES);
    for (const storeName of stores) {
      await this.clear(storeName);
    }
    Utils.log('IndexedDB temizlendi', 'success');
  }
};

