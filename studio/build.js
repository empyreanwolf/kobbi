// Turns studio/studio.html into src/studioHtml.ts so the editor ships inside the app. Run: npm run studio
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'studio.html'), 'utf8');
fs.writeFileSync(path.join(__dirname, '../src/studioHtml.ts'), '// Generated from studio/studio.html by "npm run studio". Edit that file, not this one.\n/* eslint-disable */\nexport const STUDIO_HTML = ' + JSON.stringify(html).replace(/<\/script/g, '<\\/script') + ';\n');
