// api/products/[id]/image.js
// POST /api/products/:id/image
//
// The original Express version saved uploaded files to its own local disk —
// that doesn't exist on Vercel (serverless functions have no persistent
// filesystem). This uses Supabase Storage instead: same idea, but the file
// lives in a Supabase bucket and gets a permanent public URL back.
//
// One-time setup required: in the Supabase dashboard, Storage → New bucket,
// name it "product-images", and make it Public. See the deployment README.

const crypto = require('crypto');
const supabase = require('../../../lib/supabase');
const { applyCors } = require('../../../lib/cors');
const { requireAuth, requireRole } = require('../../../lib/auth');

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const ALLOWED_TYPES = Object.keys(EXTENSIONS);
const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const BUCKET = 'product-images';

// Vercel functions need raw body access for file uploads — disable the
// default JSON body parser for this route only.
module.exports.config = { api: { bodyParser: false } };

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Minimal multipart/form-data parser for a single file field named "image".
// This avoids pulling in multer (which expects Express's req/res shape) —
// for a single-file upload this hand-rolled parser is simpler than adapting
// a library built for a different framework.
function parseMultipart(buffer, contentType) {
  const boundaryMatch = contentType.match(/boundary=(.+)$/);
  if (!boundaryMatch) throw new Error('Invalid multipart request.');
  const boundary = '--' + boundaryMatch[1];
  const parts = buffer.toString('binary').split(boundary);

  for (const part of parts) {
    if (!part.includes('name="image"')) continue;
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const headers = part.slice(0, headerEnd);
    const filenameMatch = headers.match(/filename="(.+?)"/);
    const contentTypeMatch = headers.match(/Content-Type: (.+)/i);
    if (!filenameMatch) continue;

    let body = part.slice(headerEnd + 4);
    if (body.endsWith('\r\n')) body = body.slice(0, -2);

    return {
      filename: filenameMatch[1],
      mimetype: contentTypeMatch ? contentTypeMatch[1].trim() : 'application/octet-stream',
      buffer: Buffer.from(body, 'binary'),
    };
  }
  return null;
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const admin = await requireAuth(req, res);
  if (!admin) return;
  if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can change product photos.')) return;

  const { id } = req.query;
  const { data: existing } = await supabase.from('products').select('id').eq('id', id).maybeSingle();
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const contentType = req.headers['content-type'] || '';
  if (!contentType.startsWith('multipart/form-data')) {
    return res.status(400).json({ error: 'Expected multipart/form-data with an "image" field.' });
  }

  const rawBody = await readRawBody(req);
  if (rawBody.length > MAX_SIZE) {
    return res.status(413).json({ error: 'Image must be under 5MB.' });
  }

  let file;
  try {
    file = parseMultipart(rawBody, contentType);
  } catch (err) {
    return res.status(400).json({ error: 'Could not parse the uploaded file.' });
  }
  if (!file) return res.status(400).json({ error: 'No image file provided.' });
  if (!ALLOWED_TYPES.includes(file.mimetype)) {
    return res.status(400).json({ error: 'Only JPG, PNG, WEBP, or GIF images are allowed.' });
  }

  const ext = EXTENSIONS[file.mimetype];
  const storagePath = `${crypto.randomBytes(16).toString('hex')}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file.buffer, { contentType: file.mimetype, upsert: false });

  if (uploadError) return res.status(500).json({ error: `Image upload failed: ${uploadError.message}` });

  const { data: publicUrlData } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
  const imageUrl = publicUrlData.publicUrl;

  const { error: updateError } = await supabase
    .from('products')
    .update({ image_url: imageUrl, updated_at: new Date().toISOString() })
    .eq('id', id);

  if (updateError) return res.status(500).json({ error: updateError.message });

  res.json({ success: true, image_url: imageUrl });
};
