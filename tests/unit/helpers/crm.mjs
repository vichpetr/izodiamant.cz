// Společné pro testy CRM: TypeScript moduly i s jejich relativními importy a D1 nad SQLite.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

export function createLoader() {
  const cache = new Map();
  const context = vm.createContext({ console, Date, crypto, URL, TextEncoder, URLSearchParams });
  return function load(path) {
    const file = resolve(path);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const require = (name) => {
      const target = name.endsWith('.json') ? resolve(dirname(file), name) : `${resolve(dirname(file), name)}.ts`;
      if (!name.startsWith('.') || !existsSync(target)) throw new Error(`Neznámý import ${name} v ${path}`);
      return target.endsWith('.json') ? JSON.parse(readFileSync(target, 'utf8')) : load(target);
    };
    vm.runInContext(`(function (exports, require) {${code}\n})`, context, { filename: file })(exports, require);
    return exports;
  };
}

export function createDb(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const statement = (sql, values = []) => {
    const run = () => {
      const result = raw.prepare(sql).run(...values);
      return { meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } };
    };
    return {
      bind: (...next) => statement(sql, next),
      first: async () => raw.prepare(sql).get(...values) ?? null,
      all: async () => ({ results: raw.prepare(sql).all(...values).map((row) => ({ ...row })) }),
      run: async () => run(),
      sync: run,
    };
  };
  const db = {
    prepare: (sql) => statement(sql),
    async batch(statements) {
      raw.exec('BEGIN');
      try {
        const out = statements.map((s) => s.sync());
        raw.exec('COMMIT');
        return out;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { raw, db };
}

/** Obsah tabulek jako čistá data – na porovnání stavu před a po vrácení. */
export function snapshot(raw, tables) {
  return JSON.parse(JSON.stringify(Object.fromEntries(tables.map((table) => [table, raw.prepare(`SELECT * FROM ${table} ORDER BY id`).all()]))));
}
