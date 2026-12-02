import { PROTOCOL_VERSION } from "@vegas/protocol";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 24, color: "#F5EEE6", background: "#141014", minHeight: "100vh" }}>
      <h1>Vegas</h1>
      <p>Walking skeleton (protocol v{PROTOCOL_VERSION}). The table arrives in checkpoint (d).</p>
    </main>
  );
}
