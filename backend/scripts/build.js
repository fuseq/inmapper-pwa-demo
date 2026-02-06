/**
 * Build Script - Cache Busting ile Dosya İşleme
 * 
 * Dosya adı formatı: {prefix}.{hash}.{ext}
 * Örnek: app.css → app.a1b2c3d4.css
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, '../public');
const DIST_DIR = path.join(__dirname, '../dist');
const MANIFEST_PATH = path.join(DIST_DIR, 'manifest.json');

// Hash'lenecek dosya uzantıları - tüm önemli dosya tipleri
const HASHABLE_EXTENSIONS = ['.css', '.js', '.json', '.svg', '.html'];

// Hash'lenmeyecek klasörler (şimdilik yok - tümünü hash'le)
const SKIP_DIRS = [];

// Hash'lenmeyecek dosyalar (özel durumlar)
const SKIP_FILES = ['.gitkeep', 'favicon.ico'];

/**
 * Dosya içeriğinden kısa hash üret
 */
function generateHash(content) {
  return crypto.createHash('md5').update(content).digest('hex').substring(0, 8);
}

/**
 * Dosya adına hash ekle: app.css → app.a1b2c3d4.css
 */
function addHashToFilename(filename, hash) {
  const ext = path.extname(filename);
  const name = path.basename(filename, ext);
  return `${name}.${hash}${ext}`;
}

/**
 * Klasörü recursive tara
 */
function scanDirectory(dir, baseDir = '') {
  const results = [];
  
  if (!fs.existsSync(dir)) return results;
  
  const items = fs.readdirSync(dir);
  
  for (const item of items) {
    const fullPath = path.join(dir, item);
    const relativePath = path.join(baseDir, item);
    const stat = fs.statSync(fullPath);
    
    if (stat.isDirectory()) {
      // Skip edilecek klasörler
      if (SKIP_DIRS.includes(item)) {
        results.push({ type: 'dir-skip', path: relativePath, fullPath });
      } else {
        results.push(...scanDirectory(fullPath, relativePath));
      }
    } else {
      results.push({ type: 'file', path: relativePath, fullPath });
    }
  }
  
  return results;
}

/**
 * Klasörü recursive kopyala (hash'siz dosyalar için)
 */
function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  
  fs.mkdirSync(dest, { recursive: true });
  
  const items = fs.readdirSync(src);
  for (const item of items) {
    const srcPath = path.join(src, item);
    const destPath = path.join(dest, item);
    const stat = fs.statSync(srcPath);
    
    if (stat.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Ana build fonksiyonu
 */
function build() {
  console.log('🔨 Build başlıyor...\n');
  
  // 1. dist/ klasörünü temizle
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });
  
  // 2. Dosyaları tara
  const files = scanDirectory(PUBLIC_DIR);
  
  // 3. Manifest objesi
  const manifest = {
    buildTime: new Date().toISOString(),
    files: {}  // originalPath → hashedPath mapping
  };
  
  let hashedCount = 0;
  let copiedCount = 0;
  
  for (const file of files) {
    // Skip edilecek klasörler - olduğu gibi kopyala
    if (file.type === 'dir-skip') {
      const destDir = path.join(DIST_DIR, file.path);
      copyDirRecursive(file.fullPath, destDir);
      console.log(`📁 ${file.path}/ (hash'siz kopyalandı)`);
      copiedCount++;
      continue;
    }
    
    const ext = path.extname(file.path).toLowerCase();
    const filename = path.basename(file.path);
    const content = fs.readFileSync(file.fullPath);
    
    // Skip edilecek dosyalar
    if (SKIP_FILES.includes(filename)) {
      const destDir = path.join(DIST_DIR, path.dirname(file.path));
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(file.fullPath, path.join(DIST_DIR, file.path));
      console.log(`📄 ${file.path} (skip - hash'siz)`);
      copiedCount++;
      continue;
    }
    
    // Hash'lenecek mi?
    if (HASHABLE_EXTENSIONS.includes(ext)) {
      // Hash üret ve yeni dosya adı oluştur
      const hash = generateHash(content);
      const dir = path.dirname(file.path);
      const originalFilename = path.basename(file.path);
      const hashedFilename = addHashToFilename(originalFilename, hash);
      const hashedPath = dir === '.' ? hashedFilename : path.join(dir, hashedFilename);
      
      // Hedef klasörü oluştur
      const destDir = path.join(DIST_DIR, dir);
      fs.mkdirSync(destDir, { recursive: true });
      
      // Dosyayı hash'li isimle kopyala
      const destPath = path.join(DIST_DIR, hashedPath);
      fs.writeFileSync(destPath, content);
      
      // Manifest'e ekle (/ ile başlat, Windows path'lerini düzelt)
      const normalizedOriginal = '/' + file.path.replace(/\\/g, '/');
      const normalizedHashed = '/' + hashedPath.replace(/\\/g, '/');
      
      manifest.files[normalizedOriginal] = {
        hashed: normalizedHashed,
        hash: hash,
        size: content.length
      };
      
      console.log(`✅ ${file.path} → ${hashedFilename}`);
      hashedCount++;
    } else {
      // Hash'lenmeyecek dosyalar - olduğu gibi kopyala
      const destDir = path.join(DIST_DIR, path.dirname(file.path));
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(file.fullPath, path.join(DIST_DIR, file.path));
      console.log(`📄 ${file.path} (hash'siz)`);
      copiedCount++;
    }
  }
  
  // 4. Manifest'i kaydet
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`\n📋 Manifest oluşturuldu: dist/manifest.json`);
  
  // 5. Özet
  console.log('\n' + '='.repeat(50));
  console.log(`✨ Build tamamlandı!`);
  console.log(`   📦 ${hashedCount} dosya hash'lendi`);
  console.log(`   📁 ${copiedCount} dosya/klasör kopyalandı`);
  console.log('='.repeat(50));
  
  return manifest;
}

// Backend'e manifest reload sinyali gönder
async function notifyBackend() {
  try {
    const response = await fetch('http://localhost:3001/api/build/reload', {
      method: 'POST'
    });
    if (response.ok) {
      const result = await response.json();
      console.log(`\n🔄 Backend manifest yenilendi (${result.filesCount} dosya)`);
    }
  } catch (error) {
    console.log('\n⚠️  Backend çalışmıyor - manifest yeniden yüklenemedi');
  }
}

// Çalıştır
build();
notifyBackend();

