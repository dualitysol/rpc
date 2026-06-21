#!/usr/bin/env node
/**
 * @layra/rpc — CLI Compiler
 *
 * Compiles @Dto() decorated classes into optimised binary view code.
 *
 * Usage:
 *   npx layra-compile <input.ts> [output.ts]
 *   npx layra-compile src/**\/*.dto.ts --out-dir src/generated
 *
 * Examples:
 *   npx layra-compile src/user.dto.ts src/generated/user.dto.ts
 *   npx layra-compile src/**\/*.dto.ts --out-dir src/generated
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname, relative, parse } from 'node:path';
import { generateBinaryView } from './generate.js';

// ── Helpers ───────────────────────────────────────────────────

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function parseArgs(args: string[]): { inputs: string[]; outDir?: string } {
  const inputs: string[] = [];
  let outDir: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out-dir' && i + 1 < args.length) {
      outDir = resolve(process.cwd(), args[++i]);
    } else if (!args[i].startsWith('--')) {
      inputs.push(resolve(process.cwd(), args[i]));
    }
  }

  return { inputs, outDir };
}

// ── Compile ───────────────────────────────────────────────────

export async function compileFile(inputPath: string, outputPath?: string): Promise<void> {
  const absInput = resolve(process.cwd(), inputPath);

  if (!existsSync(absInput)) {
    console.error(`❌ File not found: ${absInput}`);
    process.exit(1);
  }

  // Dynamic import — loads decorated classes at runtime
  const mod = await import(absInput);

  // Find all classes with @Dto() metadata
  const dtoClasses: any[] = [];
  for (const key of Object.keys(mod)) {
    const exported = mod[key];
    if (typeof exported === 'function' && exported.name) {
      const hasDtoFields = exported[Symbol.for('layra:dto:fields')];
      if (hasDtoFields && Array.isArray(hasDtoFields) && hasDtoFields.length > 0) {
        dtoClasses.push(exported);
      }
    }
  }

  if (dtoClasses.length === 0) {
    console.error(`❌ No @Dto() classes found in ${inputPath}.`);
    process.exit(1);
  }

  const parts: string[] = [];
  for (const cls of dtoClasses) {
    console.log(`  📦 ${cls.name}`);
    const code = generateBinaryView(cls, { generateFieldSlices: true });
    parts.push(code);
  }

  const output = parts.join('\n');

  if (outputPath) {
    const absOutput = resolve(process.cwd(), outputPath);
    const dir = dirname(absOutput);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(absOutput, output, 'utf-8');
    console.log(`  ✅ ${absOutput}`);
  } else {
    process.stdout.write(output);
  }
}

// ── CLI ───────────────────────────────────────────────────────

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length < 1 || args[0] === '--help' || args[0] === '-h') {
    console.log(`
  @layra/rpc — DTO Compiler

  Usage:
    layra-compile <input.ts> [output.ts]
    layra-compile src/*.dto.ts --out-dir src/generated

  Examples:
    layra-compile src/user.dto.ts src/generated/user.dto.ts
    layra-compile src/*.dto.ts --out-dir src/generated
    `);
    process.exit(0);
  }

  const { inputs, outDir } = parseArgs(args);

  for (const input of inputs) {
    if (outDir) {
      const parsed = parse(input);
      const output = resolve(outDir, parsed.name + '.generated' + parsed.ext);
      compileFile(input, output).catch(err => {
        console.error(`❌ Failed: ${input}`, err.message);
        process.exit(1);
      });
    } else {
      // Last input gets the single output (if provided after --out-dir or as second arg)
      const outputIdx = args.indexOf(input) + 1;
      const output = (outputIdx < args.length && !args[outputIdx].startsWith('--'))
        ? args[outputIdx] : undefined;
      compileFile(input, output).catch(err => {
        console.error(`❌ Failed: ${input}`, err.message);
        process.exit(1);
      });
    }
  }
}
