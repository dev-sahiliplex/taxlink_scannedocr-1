/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ['sharp', 'canvas', 'pdfjs-dist', 'pdf-poppler'],
  },
};

module.exports = nextConfig;
