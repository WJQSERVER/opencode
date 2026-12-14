// Stands in for the web UI archive Bun's build embeds. The smoke calls only /api routes, which
// never load the UI assets, so an empty archive is enough for the experiment.
export default () => new Uint8Array()
