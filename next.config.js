/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Pages that were removed. Old bookmarks and home-screen shortcuts still point at them.
  async redirects() {
    return ["/calendar", "/todos"].map((source) => ({ source, destination: "/dashboard", permanent: false }));
  },
};

module.exports = nextConfig;
