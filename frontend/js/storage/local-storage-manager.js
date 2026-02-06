/**
 * INMAPPER PWA - LocalStorage Manager
 * Küçük boyutlu kullanıcı tercihlerini ve state'i yönetir
 */

const LocalStorageManager = {
  /**
   * Değer kaydet
   */
  set(key, value) {
    try {
      const serialized = JSON.stringify({
        value,
        timestamp: Date.now()
      });
      localStorage.setItem(key, serialized);
      return true;
    } catch (error) {
      Utils.log(`LocalStorage yazma hatası: ${error.message}`, 'error');
      return false;
    }
  },

  /**
   * Değer oku
   */
  get(key, defaultValue = null) {
    try {
      const item = localStorage.getItem(key);
      if (!item) return defaultValue;
      
      const parsed = JSON.parse(item);
      return parsed.value !== undefined ? parsed.value : defaultValue;
    } catch (error) {
      Utils.log(`LocalStorage okuma hatası: ${error.message}`, 'error');
      return defaultValue;
    }
  },

  /**
   * Değeri ve timestamp'i oku
   */
  getWithMeta(key) {
    try {
      const item = localStorage.getItem(key);
      if (!item) return null;
      return JSON.parse(item);
    } catch (error) {
      return null;
    }
  },

  /**
   * Değer sil
   */
  remove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      return false;
    }
  },

  /**
   * Tüm Inmapper verilerini temizle
   */
  clear() {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('inmapper_')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
      return true;
    } catch (error) {
      return false;
    }
  },

  // ============================================
  // Specific Getters/Setters
  // ============================================

  /**
   * Mevcut venue'yu kaydet
   */
  setCurrentVenue(venueId) {
    return this.set(CONFIG.STORAGE_KEYS.CURRENT_VENUE, venueId);
  },

  /**
   * Mevcut venue'yu oku
   */
  getCurrentVenue() {
    return this.get(CONFIG.STORAGE_KEYS.CURRENT_VENUE, CONFIG.DEFAULT_VENUE);
  },

  /**
   * Kullanıcı tercihlerini kaydet
   */
  setPreferences(preferences) {
    const current = this.getPreferences();
    return this.set(CONFIG.STORAGE_KEYS.USER_PREFERENCES, {
      ...current,
      ...preferences
    });
  },

  /**
   * Kullanıcı tercihlerini oku
   */
  getPreferences() {
    return this.get(CONFIG.STORAGE_KEYS.USER_PREFERENCES, {
      language: 'tr',
      theme: 'light',
      lastFloor: null,
      accessibleRoute: false
    });
  },

  /**
   * Son senkronizasyon zamanını kaydet
   */
  setLastSync(timestamp = Date.now()) {
    return this.set(CONFIG.STORAGE_KEYS.LAST_SYNC, timestamp);
  },

  /**
   * Son senkronizasyon zamanını oku
   */
  getLastSync() {
    return this.get(CONFIG.STORAGE_KEYS.LAST_SYNC, null);
  },

  /**
   * Dosya versiyonlarını kaydet
   */
  setFileVersions(versions) {
    return this.set(CONFIG.STORAGE_KEYS.FILE_VERSIONS, versions);
  },

  /**
   * Dosya versiyonlarını oku
   */
  getFileVersions() {
    return this.get(CONFIG.STORAGE_KEYS.FILE_VERSIONS, {});
  },

  /**
   * Tek bir dosya versiyonunu güncelle
   */
  updateFileVersion(path, version) {
    const versions = this.getFileVersions();
    versions[path] = version;
    return this.setFileVersions(versions);
  },

  /**
   * Offline mod durumunu kaydet
   */
  setOfflineMode(isOffline) {
    return this.set(CONFIG.STORAGE_KEYS.OFFLINE_MODE, isOffline);
  },

  /**
   * Offline mod durumunu oku
   */
  isOfflineMode() {
    return this.get(CONFIG.STORAGE_KEYS.OFFLINE_MODE, false);
  },

  // ============================================
  // Storage Info
  // ============================================

  /**
   * LocalStorage kullanım bilgisi
   */
  getStorageInfo() {
    let totalSize = 0;
    const items = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('inmapper_')) {
        const value = localStorage.getItem(key);
        const size = new Blob([value]).size;
        totalSize += size;
        items.push({ key, size });
      }
    }

    return {
      totalSize,
      totalSizeFormatted: Utils.formatBytes(totalSize),
      itemCount: items.length,
      items: items.sort((a, b) => b.size - a.size)
    };
  }
};

