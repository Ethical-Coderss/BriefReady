import { cpSync, mkdirSync } from 'node:fs';

// tsc does not copy JSON or static assets; keep them next to compiled code.
mkdirSync('dist/knowledge', { recursive: true });
cpSync('server/knowledge', 'dist/knowledge', { recursive: true });
