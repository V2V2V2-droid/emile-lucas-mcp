
export default function Home() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f6f3eb',
        color: '#53634d',
        fontFamily: 'Georgia, serif',
        textAlign: 'center',
        padding: '24px',
      }}
    >
      <div>
        <h1>Émilie &amp; Lucas</h1>

        <p>Wedding Calendar — MCP Server</p>

        <p>Private ChatGPT integration</p>

        <a
          href="https://emile-lucas.vercel.app"
          style={{ color: '#53634d' }}
        >
          Open the wedding calendar
        </a>
      </div>
    </main>
  )
}
