import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Build manifest'i yükle
let buildManifest = null;
const MANIFEST_PATH = join(__dirname, '../dist/manifest.json');

function loadBuildManifest() {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      buildManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
      console.log(`📦 Build manifest yüklendi (${Object.keys(buildManifest.files).length} dosya)`);
    } else {
      console.log('⚠️  Build manifest bulunamadı - npm run build çalıştırın');
    }
  } catch (error) {
    console.error('❌ Manifest yükleme hatası:', error.message);
  }
}
loadBuildManifest();

// Middleware
app.use(cors());
app.use(compression());
app.use(express.json());

// URL Rewriting Middleware - Original URL → Hashed URL
app.use('/static', (req, res, next) => {
  if (!buildManifest || !buildManifest.files) {
    return next();
  }
  
  // Request path'i manifest'te ara
  const originalPath = req.path; // örn: /css/app.css
  const fileInfo = buildManifest.files[originalPath];
  
  if (fileInfo && fileInfo.hashed) {
    // Hash'li dosyaya yönlendir (internal rewrite)
    console.log(`[URL Rewrite] ${originalPath} → ${fileInfo.hashed}`);
    req.url = fileInfo.hashed;
  }
  
  next();
});

// Hash'li dosyalar için - dist/ klasöründen (uzun cache)
app.use('/static', express.static(join(__dirname, '../dist'), {
  etag: true,
  lastModified: true,
  maxAge: '1y',  // Hash'li dosyalar uzun süre cache'lenebilir
  immutable: true,
  setHeaders: (res, filePath) => {
    // Hash'li dosyalar için immutable cache
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}));

// API Routes

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Build manifest endpoint - Frontend bu manifest'i kullanarak hash'li URL'leri alır
app.get('/api/build/manifest', (req, res) => {
  if (!buildManifest) {
    return res.status(404).json({ 
      error: 'Build manifest bulunamadı',
      hint: 'npm run build komutunu çalıştırın'
    });
  }
  res.json(buildManifest);
});

// Manifest'i yeniden yükle (build sonrası)
app.post('/api/build/reload', (req, res) => {
  loadBuildManifest();
  res.json({ 
    success: true, 
    message: 'Manifest yeniden yüklendi',
    filesCount: buildManifest ? Object.keys(buildManifest.files).length : 0
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Inmapper PWA Demo Backend çalışıyor: http://localhost:${PORT}`);
  console.log(`📁 API endpoints:`);
  console.log(`   GET  /api/health`);
  console.log(`   GET  /api/build/manifest`);
  console.log(`   POST /api/build/reload`);
});

