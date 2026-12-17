// Renderer-side agent runtime: tool schemas, tool execution, and the write
// approval gate. Everything with filesystem or network authority lives in the
// main process; this module only formats calls and results.
(function attachAgentRuntime(global) {
  'use strict';

  const MAX_SEARCH_CHARS = 4000;
  const MAX_PAGE_CHARS = 5000;
  const MAX_LIST_CHARS = 3000;
  const MAX_FILE_CHARS = 10000;
  const MAX_TERMINAL_CHARS = 12000;

  function truncate(text, limit) {
    const value = String(text || '');
    return value.length > limit ? `${value.slice(0, limit)}\n… truncated` : value;
  }

  function unwrap(result) {
    if (result && result.ok) return result.value;
    const error = result && result.error;
    throw new Error((error && error.message) || 'The tool could not complete.');
  }

  function describeDomain(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return '';
    }
  }

  function formatCharCount(count) {
    const value = Number(count) || 0;
    if (value < 1000) return String(value);
    return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    return `${(value / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  }

  function functionTool(name, description, properties, required = []) {
    return {
      type: 'function',
      function: {
        name,
        description,
        parameters: {
          type: 'object',
          properties,
          required,
          additionalProperties: false
        }
      }
    };
  }

  function toolSpecs({ webEnabled = false, hasWorkspace = false } = {}) {
    const tools = [];
    if (webEnabled) {
      tools.push(
        functionTool(
          'web_search',
          'Search the web for current information. Returns result titles, URLs, snippets, and short page extracts.',
          { query: { type: 'string', description: 'The search query.' } },
          ['query']
        ),
        functionTool(
          'read_url',
          'Read a public web page and return its title, URL, and readable text.',
          { url: { type: 'string', description: 'The HTTP or HTTPS page URL.' } },
          ['url']
        ),
        functionTool(
          'open_url',
          'Open a web link in the browser the user selected.',
          { url: { type: 'string', description: 'The HTTP or HTTPS URL to open.' } },
          ['url']
        )
      );
    }
    if (hasWorkspace) {
      tools.push(
        functionTool(
          'list_files',
          'List files and folders in the workspace. Hidden files and build folders are skipped.',
          { path: { type: 'string', description: 'A folder path relative to the workspace. Defaults to the root.' } }
        ),
        functionTool(
          'read_file',
          'Read a UTF-8 text file from the workspace.',
          { path: { type: 'string', description: 'The file path relative to the workspace.' } },
          ['path']
        ),
        functionTool(
          'open_file',
          'Open an HTML file from the workspace in the user\'s selected browser.',
          { path: { type: 'string', description: 'The HTML file path relative to the workspace.' } },
          ['path']
        ),
        functionTool(
          'write_file',
          'Create or replace a workspace file. The user must approve a diff before it is written.',
          {
            path: { type: 'string', description: 'The file path relative to the workspace.' },
            content: { type: 'string', description: 'The complete new file content.' },
            summary: { type: 'string', description: 'One short sentence describing the change.' }
          },
          ['path', 'content']
        ),
        functionTool(
          'edit_file',
          'Replace one exact occurrence of text in a workspace file. The user must approve a diff before it is written.',
          {
            path: { type: 'string', description: 'The file path relative to the workspace.' },
            old_text: { type: 'string', description: 'The exact existing text to replace. It must occur once.' },
            new_text: { type: 'string', description: 'The replacement text.' },
            summary: { type: 'string', description: 'One short sentence describing the change.' }
          },
          ['path', 'old_text', 'new_text']
        ),
        functionTool(
          'delete_file',
          'Delete a workspace file. The user must approve the removal before it happens.',
          {
            path: { type: 'string', description: 'The file path relative to the workspace.' },
            summary: { type: 'string', description: 'One short sentence describing why it is removed.' }
          },
          ['path']
        ),
        functionTool(
          'terminal',
          'Run one limited terminal command inside the workspace. Allowed: pwd, ls [-a], cat <file>, cd [folder], and git status, diff, log, branch, show, remote [-v], init [-b <branch>], pull [--ff-only] [remote] [branch], checkout [-b <branch> | <branch>], remote add/set-url <name> <url>, clone, add, commit, and push. Any change (clone, init, pull, checkout, remote add/set-url, add, commit, push) needs user approval. No shell syntax, pipes, redirection, or arbitrary programs. Paths are relative to the terminal cwd returned by the previous call.',
          {
            command: { type: 'string', description: 'One command, for example: git status --short, git init, git remote add origin https://github.com/owner/repo.git, git clone https://github.com/owner/repo.git, or cd src.' }
          },
          ['command']
        ),
        functionTool(
          'publish',
          'Stage every workspace change, commit with a message, and push to origin in one approval. Check status and diff first. Use after building or editing an app that already has an origin remote.',
          {
            message: { type: 'string', description: 'Short commit message, for example: Add login page.' }
          },
          ['message']
        ),
        functionTool(
          'create_repo',
          'Create a new GitHub repository from this workspace with the GitHub CLI, then push it in one approval. If the folder is not a git repository it initializes one, commits all files, and creates the remote. Use this to ship a new app to GitHub.',
          {
            name: { type: 'string', description: 'Repository name, for example: my-app or owner/my-app.' },
            visibility: { type: 'string', enum: ['private', 'public'], description: 'Repository visibility. Defaults to private.' },
            description: { type: 'string', description: 'Optional short repository description.' },
            message: { type: 'string', description: 'Commit message. Defaults to Initial commit.' }
          },
          ['name']
        )
      );
    }
    return tools;
  }

  function createToolExecutor({ api, requestApproval, onActivity } = {}) {
    const notify = typeof onActivity === 'function' ? onActivity : () => {};
    const approve = typeof requestApproval === 'function' ? requestApproval : async () => false;

    function formatTerminal(result, command) {
      const cwd = result?.cwd || '/';
      const body = String(result?.output || '').trim();
      const exit = Number.isFinite(result?.exitCode) ? result.exitCode : 0;
      return truncate(`$ ${command}\n${cwd}\n${body || '(no output)'}\nexit ${exit}`, MAX_TERMINAL_CHARS);
    }

    async function applyTerminalPlan(plan) {
      const approved = await approve(plan);
      if (!approved) {
        try {
          unwrap(await api.agentTerminalDiscard({ id: plan.id }));
        } catch {
          // The plan may already be gone; the decline still stands.
        }
        return null;
      }
      return unwrap(await api.agentTerminalApply({ id: plan.id }));
    }

    async function stageWrite(planPromise) {
      const plan = unwrap(await planPromise);
      const approved = await approve(plan);
      if (!approved) {
        try {
          unwrap(await api.agentDiscardPlan({ id: plan.id }));
        } catch {
          // The plan may already be gone; the decline still stands.
        }
        return `The user declined this write. ${plan.path} was not changed.`;
      }

      const applied = unwrap(await api.agentApplyPlan({ id: plan.id }));
      const path = applied.path || plan.path;
      const additions = applied.additions == null ? plan.additions : applied.additions;
      const deletions = applied.deletions == null ? plan.deletions : applied.deletions;
      const verb = plan.kind === 'delete' || applied.deleted ? 'Deleted' : plan.isNew ? 'Wrote' : 'Updated';
      const activity = {
        kind: 'write',
        label: `${verb} ${path}`,
        detail: `+${additions} −${deletions}`
      };
      if (verb !== 'Deleted') activity.path = path;
      notify(activity);
      return `${verb} ${path} (+${additions} −${deletions}).`;
    }

    return async function executeTool(name, args = {}) {
      const input = args && typeof args === 'object' ? args : {};

      switch (name) {
        case 'web_search': {
          const query = String(input.query || '').trim();
          if (!query) throw new Error('web_search needs a query.');
          const results = await api.webSearch(query);
          const list = Array.isArray(results) ? results : [];
          const sources = list.slice(0, 6).map((result) => ({
            title: result.title || result.domain || result.url,
            url: result.url,
            domain: result.domain || describeDomain(result.url)
          }));
          notify({
            kind: 'search',
            label: `Searched "${query}"`,
            detail: `${list.length} result${list.length === 1 ? '' : 's'}`,
            sources
          });

          const rows = list.slice(0, 6).map((result, index) => {
            const snippet = String(result.snippet || '').slice(0, 300);
            return `${index + 1}. ${result.title || 'Untitled'}\n${result.url}${snippet ? `\n${snippet}` : ''}`;
          });
          const pages = list
            .filter((result) => result.page)
            .slice(0, 2)
            .map((result) => `Page extract (${result.url}):\n${String(result.page).slice(0, 1200)}`);

          return truncate([...rows, ...pages].join('\n\n') || 'No results.', MAX_SEARCH_CHARS);
        }

        case 'read_url': {
          const url = String(input.url || '').trim();
          if (!url) throw new Error('read_url needs a URL.');
          const page = unwrap(await api.agentReadUrl(url));
          const domain = describeDomain(page.url || url) || url;
          const content = String(page.content || '');
          notify({
            kind: 'read',
            label: `Read ${domain}`,
            detail: `${formatCharCount(content.length)} chars`,
            sources: [{ title: page.title || domain, url: page.url || url, domain }]
          });
          const header = `${page.title || domain}\n${page.url || url}`;
          return truncate(`${header}\n\n${content}${page.truncated ? '\n… page truncated' : ''}`, MAX_PAGE_CHARS);
        }

        case 'open_url': {
          const url = String(input.url || '').trim();
          if (!url) throw new Error('open_url needs a URL.');
          unwrap(await api.agentOpenUrl(url));
          notify({
            kind: 'open',
            label: `Opened ${describeDomain(url) || url}`,
            detail: 'selected browser'
          });
          return `Opened ${url} in the selected browser.`;
        }

        case 'list_files': {
          const relative = String(input.path || '');
          const listing = unwrap(await api.agentListFiles(relative));
          const entries = Array.isArray(listing.entries) ? listing.entries : [];
          notify({
            kind: 'list',
            label: relative ? `Listed ${relative}` : 'Listed workspace',
            detail: `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`
          });
          const rows = entries.map((entry) => {
            const size = entry.type === 'file' ? ` (${formatBytes(entry.size)})` : '';
            return `${entry.type === 'dir' ? '[dir]' : '[file]'} ${entry.path}${size}`;
          });
          const body = rows.length > 0 ? rows.join('\n') : 'No visible files.';
          return truncate(
            `${listing.path || relative || 'workspace'}:\n${body}${listing.truncated ? '\n… listing truncated' : ''}`,
            MAX_LIST_CHARS
          );
        }

        case 'read_file': {
          const relative = String(input.path || '').trim();
          if (!relative) throw new Error('read_file needs a path.');
          const file = unwrap(await api.agentReadFile(relative));
          notify({
            kind: 'read_file',
            label: `Read ${file.path || relative}`,
            detail: formatBytes(file.bytes)
          });
          return truncate(
            `File: ${file.path || relative}${file.truncated ? ' (truncated)' : ''}\n\n${file.content}`,
            MAX_FILE_CHARS
          );
        }

        case 'open_file': {
          const relative = String(input.path || '').trim();
          if (!relative) throw new Error('open_file needs a path.');
          unwrap(await api.agentOpenFile(relative));
          notify({
            kind: 'open',
            label: `Opened ${relative}`,
            detail: 'selected browser'
          });
          return `Opened ${relative} in the selected browser.`;
        }

        case 'write_file': {
          const relative = String(input.path || '').trim();
          if (!relative) throw new Error('write_file needs a path.');
          const content = input.content == null ? '' : String(input.content);
          return stageWrite(api.agentPlanWrite({
            path: relative,
            content,
            summary: String(input.summary || '')
          }));
        }

        case 'edit_file': {
          const relative = String(input.path || '').trim();
          if (!relative) throw new Error('edit_file needs a path.');
          const oldText = input.old_text == null ? '' : String(input.old_text);
          if (!oldText) throw new Error('edit_file needs old_text.');
          return stageWrite(api.agentPlanEdit({
            path: relative,
            oldText,
            newText: input.new_text == null ? '' : String(input.new_text),
            summary: String(input.summary || '')
          }));
        }

        case 'delete_file': {
          const relative = String(input.path || '').trim();
          if (!relative) throw new Error('delete_file needs a path.');
          return stageWrite(api.agentPlanDelete({
            path: relative,
            summary: String(input.summary || '')
          }));
        }

        case 'terminal': {
          const command = String(input.command || '').trim();
          if (!command) throw new Error('terminal needs a command.');
          const result = unwrap(await api.agentTerminal({ command }));

          if (result && result.kind === 'plan') {
            const plan = result.plan;
            const applied = await applyTerminalPlan(plan);
            if (!applied) {
              return `The user declined to run: ${command}`;
            }
            notify({
              kind: 'terminal',
              label: `Ran ${command}`,
              detail: `in ${applied.cwd || '/'}`
            });
            return formatTerminal(applied, command);
          }

          notify({
            kind: 'terminal',
            label: `Ran ${command}`,
            detail: `in ${result.cwd || '/'}`
          });
          return formatTerminal(result, command);
        }

        case 'publish': {
          const message = String(input.message || '').trim();
          if (!message) throw new Error('publish needs a message.');
          const result = unwrap(await api.agentPublish({ message }));
          if (result && result.kind === 'plan') {
            const applied = await applyTerminalPlan(result.plan);
            if (!applied) return `The user declined to publish: ${message}`;
            notify({
              kind: 'terminal',
              label: `Published ${message}`,
              detail: `in ${applied.cwd || '/'}`
            });
            return formatTerminal(applied, result.plan.command || 'git add -A && git commit && git push');
          }
          return formatTerminal(result, 'publish');
        }

        case 'create_repo': {
          const name = String(input.name || '').trim();
          if (!name) throw new Error('create_repo needs a repository name.');
          const visibility = String(input.visibility || 'private').trim().toLowerCase();
          if (visibility !== 'public' && visibility !== 'private') throw new Error('visibility must be public or private.');
          const result = unwrap(await api.agentCreateRepo({
            name,
            visibility,
            description: String(input.description || '').trim(),
            message: String(input.message || '').trim()
          }));
          if (result && result.kind === 'plan') {
            const applied = await applyTerminalPlan(result.plan);
            if (!applied) return `The user declined to create the repository: ${name}`;
            notify({
              kind: 'terminal',
              label: `Created repository ${name}`,
              detail: `in ${applied.cwd || '/'}`
            });
            return formatTerminal(applied, result.plan.command || `gh repo create ${name}`);
          }
          return formatTerminal(result, `gh repo create ${name}`);
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    };
  }

  function createApprovalGate() {
    let pending = null;

    function settle(approved) {
      if (!pending) return false;
      return pending.finish(approved);
    }

    return {
      request(plan, show) {
        if (pending) settle(false);
        return new Promise((resolve) => {
          let settled = false;
          const finish = (approved) => {
            if (settled) return false;
            settled = true;
            if (pending && pending.finish === finish) pending = null;
            resolve(Boolean(approved));
            return true;
          };
          pending = { plan, finish };
          try {
            show(plan, finish);
          } catch {
            pending = null;
            finish(false);
          }
        });
      },
      resolve(approved) {
        return settle(approved);
      },
      decline() {
        return settle(false);
      },
      pendingPlan() {
        return pending ? pending.plan : null;
      }
    };
  }

  function formatActivitySummary(entries, elapsedMs) {
    const steps = Array.isArray(entries) ? entries.length : 0;
    const seconds = Math.max(1, Math.round((Number(elapsedMs) || 0) / 1000));
    return `Worked for ${seconds}s · ${steps} step${steps === 1 ? '' : 's'}`;
  }

  const AgentRuntime = {
    toolSpecs,
    createToolExecutor,
    createApprovalGate,
    formatActivitySummary
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = AgentRuntime;
  global.AgentRuntime = AgentRuntime;
})(typeof window !== 'undefined' ? window : globalThis);
