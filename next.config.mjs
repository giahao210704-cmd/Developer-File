export default {
  output: 'export',
  trailingSlash: true,
  devIndicators: false,
  experimental: { cpus: 2 },
  webpack(config, { isServer, webpack }) {
    // PptxGenJS marks its two Node-only imports as disabled for the browser.
    if (!isServer)
      config.plugins.push(
        new webpack.IgnorePlugin({ resourceRegExp: /^node:(fs|https)$/, contextRegExp: /pptxgenjs/ }),
      )
    return config
  },
}
