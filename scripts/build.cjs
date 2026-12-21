const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..'); process.chdir(root);
// Vercel serves pages through api/index.js and assets from this output directory.
fs.mkdirSync('public', { recursive: true });
execFileSync(process.execPath, ['scripts/build-icons.cjs'], { stdio: 'inherit' });
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js', '-i', 'assets/input.css', '-o', 'assets/tailwind.css', '--minify'], { stdio: 'inherit' });
fs.mkdirSync('dist/assets', { recursive: true });
for (const name of ['server.js','backend.js','robots.txt','sitemap.xml','sw.js']) if (fs.existsSync(name)) { fs.copyFileSync(name, path.join('dist', name)); fs.copyFileSync(name, path.join('public', name)); }
for(const dir of ['website','admin','accounts','lib'])fs.cpSync(dir,path.join('dist',dir),{recursive:true});
for (const name of ['tailwind.css', 'lucide.js', 'dss-mark.svg', 'dss-og.svg', 'manifest.webmanifest', 'webinar-poster.jpeg']) if (fs.existsSync(path.join('assets', name))) fs.copyFileSync(path.join('assets', name), path.join('dist/assets', name));
fs.cpSync('uploads', 'dist/uploads', { recursive: true });
fs.writeFileSync('dist/package.json', JSON.stringify({ name: 'dss-website', private: true, scripts: { start: 'node server.js' }, dependencies: JSON.parse(fs.readFileSync('package.json')).dependencies }, null, 2));
console.log('Built dist. Run it with node dist/server.js; a Node server is required.');

fs.cpSync('assets/fonts','dist/assets/fonts',{recursive:true});
if (fs.existsSync('assets/certificates')) fs.cpSync('assets/certificates','dist/assets/certificates',{recursive:true});
if (fs.existsSync('assets/team')) fs.cpSync('assets/team','dist/assets/team',{recursive:true});
fs.cpSync('dist/assets','public/assets',{recursive:true});
fs.cpSync('website/styles','public/website/styles',{recursive:true});
fs.cpSync('website/scripts','public/website/scripts',{recursive:true});
fs.mkdirSync('public/admin',{recursive:true});
fs.copyFileSync('website/scripts/app.js','public/app.js');
fs.copyFileSync('admin/portal.css','public/portal.css');
fs.copyFileSync('admin/portal.js','public/portal.js');
fs.copyFileSync('admin/editor.js','public/admin/editor.js');
fs.copyFileSync('admin/banners.js','public/admin/banners.js');
