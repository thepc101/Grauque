// MCP — Model Context Protocol client manager.
// Servers are configured as JSON in Settings; Grauque discovers their tools
// and can call them while answering through Groq's tool-calling.

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

let StreamableHTTPClientTransport;
let SSEClientTransport;
try {
  ({ StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js'));
} catch (_) { /* older SDK */ }
try {
  ({ SSEClientTransport } = require('@modelcontextprotocol/sdk/client/sse.js'));
} catch (_) { /* older SDK */ }

class McpManager {
  constructor() {
    this.entries = new Map(); // name -> { client, transport, config, tools }
    this.config = [];
  }

  // Apply the settings array; starts and stops servers as needed.
  applyConfig(servers) {
    this.config = Array.isArray(servers) ? servers.filter(s => s && s.name && !s.builtin) : [];
    const wanted = new Map(this.config.map(server => [server.name, server]));

    // Stop removed or changed servers.
    for (const [name, entry] of this.entries) {
      const want = wanted.get(name);
      const same = want && JSON.stringify(want) === JSON.stringify(entry.config);
      if (!same) this.stopServer(name);
    }

    // Start new ones in the background; the app never blocks on them.
    for (const [name, config] of wanted) {
      if (!this.entries.has(name)) {
        this.startServer(name, config).catch(err => {
          console.warn(`[MCP] ${name} failed to start: ${err.message}`);
        });
      }
    }
  }

  sanitizeName(name) {
    return String(name).toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/^([0-9_-])/, 's$1');
  }

  async startServer(name, config) {
    const client = new Client(
      { name: 'grauque', version: '2.0.0' },
      { capabilities: {} }
    );

    let transport;
    if (config.url) {
      const url = new URL(config.url);
      if (StreamableHTTPClientTransport) {
        transport = new StreamableHTTPClientTransport(url);
      } else if (SSEClientTransport) {
        transport = new SSEClientTransport(url);
      } else {
        throw new Error('No HTTP transport available');
      }
    } else if (config.command) {
      transport = new StdioClientTransport({
        command: config.command,
        args: Array.isArray(config.args) ? config.args : [],
        env: { ...process.env, ...(config.env || {}) },
        stderr: 'pipe'
      });
    } else {
      throw new Error('Each server needs either a command or a url');
    }

    await client.connect(transport);
    const { tools } = await client.listTools();

    this.entries.set(name, {
      client,
      transport,
      config,
      tools: Array.isArray(tools) ? tools : []
    });
    console.log(`[MCP] ${name} connected — ${this.entries.get(name).tools.length} tools`);
  }

  async stopServer(name) {
    const entry = this.entries.get(name);
    if (!entry) return;
    this.entries.delete(name);
    try {
      await entry.client.close();
    } catch (_) { /* already gone */ }
  }

  async stopAll() {
    for (const name of [...this.entries.keys()]) {
      await this.stopServer(name);
    }
  }

  // Aggregate tool list for the renderer.
  listTools() {
    const tools = [];
    for (const entry of this.entries.values()) {
      for (const tool of entry.tools) {
        tools.push({
          server: entry.config.name,
          name: tool.name || 'tool',
          description: tool.description || '',
          inputSchema: tool.inputSchema || { type: 'object' }
        });
      }
    }
    return tools;
  }

  async callTool(serverName, toolName, args) {
    const entry = this.entries.get(serverName);
    if (!entry) {
      throw new Error(`MCP server "${serverName}" is not running`);
    }
    const result = await entry.client.callTool({ name: toolName, arguments: args || {} });
    return this.serializeResult(result);
  }

  serializeResult(result) {
    let text = '';
    const content = result && result.content;
    if (Array.isArray(content)) {
      text = content.map(item => {
        if (item && item.type === 'text' && typeof item.text === 'string') return item.text;
        if (item && item.type) return `[${item.type} content]`;
        return JSON.stringify(item);
      }).join('\n');
    } else if (typeof content === 'string') {
      text = content;
    } else {
      text = JSON.stringify(result ?? {});
    }
    if (result && result.isError) {
      text = `Tool error: ${text}`;
    }
    return text.slice(0, 12000);
  }

  status() {
    let toolCount = 0;
    for (const entry of this.entries.values()) {
      toolCount += entry.tools.length;
    }
    return {
      servers: this.entries.size,
      configured: this.config.length,
      tools: toolCount
    };
  }
}

module.exports = new McpManager();
