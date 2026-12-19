// Static export: the whole app is plain HTML/JS/CSS, so it can be hosted anywhere
// (Vercel, GitHub Pages, Netlify, S3, nginx) with no server.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  ...(basePath ? { basePath, assetPrefix: basePath } : {}),
};

export default nextConfig;
