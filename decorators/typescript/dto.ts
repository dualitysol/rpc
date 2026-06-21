import * as fs from 'fs';
import * as path from 'path';

export type FieldType = 'string' | 'number' | 'boolean';

type FieldInfo = {
	name: string;
	tsType: string;
	decType: string;
	param?: string;
	maxLen?: number;
	size: number;
};

type RuntimeFieldInfo = {
	name: string;
	type: FieldType;
	maxLen?: number;
};

const DTO_FIELDS = Symbol.for('layra:dto:fields');

export function Field(type: FieldType, maxLen?: number) {
	return function (...args: any[]) {
		// Legacy decorators: @Field() on class property in TS/Babel legacy mode.
		if (args.length >= 2 && (typeof args[1] === 'string' || typeof args[1] === 'symbol')) {
			const target = args[0];
			const propertyKey = String(args[1]);
			const ctor = target?.constructor;
			if (!ctor) return;
			if (!Object.prototype.hasOwnProperty.call(ctor, DTO_FIELDS)) {
				Object.defineProperty(ctor, DTO_FIELDS, {
					value: [] as RuntimeFieldInfo[],
					enumerable: false,
					configurable: false,
					writable: false,
				});
			}
			(ctor[DTO_FIELDS] as RuntimeFieldInfo[]).push({ name: propertyKey, type, maxLen });
			return;
		}

		// Stage-3 decorators: @Field() on class field.
		if (args.length === 2 && args[1] && typeof args[1] === 'object' && 'name' in args[1]) {
			const context = args[1];
			if (typeof context.addInitializer === 'function') {
				context.addInitializer(function (this: any) {
					const ctor = this.constructor;
					if (!Object.prototype.hasOwnProperty.call(ctor, DTO_FIELDS)) {
						Object.defineProperty(ctor, DTO_FIELDS, {
							value: [] as RuntimeFieldInfo[],
							enumerable: false,
							configurable: false,
							writable: false,
						});
					}
					(ctor[DTO_FIELDS] as RuntimeFieldInfo[]).push({ name: String(context.name), type, maxLen });
				});
			}
		}
	};
}

export function getDtoFields(ctor: any): readonly RuntimeFieldInfo[] {
	const fields = ctor?.[DTO_FIELDS] as RuntimeFieldInfo[] | undefined;
	return fields ?? [];
}

function capitalize(s: string) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

function parseExample(source: string) {
	const classMatch = source.match(/export\s+class\s+([A-Za-z0-9_]+)/);
	if (!classMatch) throw new Error('No exported class found');
	const className = classMatch[1];

	const fieldRegex = /@Field\(\s*['"](\w+)['"](?:\s*,\s*(\d+))?\s*\)[\s\r\n]*([A-Za-z0-9_$]+)\s*:\s*([A-Za-z0-9_\[\]]+)\s*;/gm;
	const fields: FieldInfo[] = [];
	let m: RegExpExecArray | null;
	while ((m = fieldRegex.exec(source)) !== null) {
		const decType = m[1];
		const param = m[2];
		const name = m[3];
		const tsType = m[4];
		let maxLen: number | undefined;
		let size: number;
		if (decType === 'string') {
			maxLen = param ? parseInt(param, 10) : 32;
			size = 1 + maxLen;
		} else if (decType === 'number') {
			size = 1;
		} else if (decType === 'boolean') {
			size = 1;
		} else {
			throw new Error('Unsupported Field type: ' + decType);
		}
		fields.push({ name, tsType, decType, param, maxLen, size });
	}
	return { className, fields };
}

function inferTypeFromDecorator(decType: FieldType): string {
	if (decType === 'string') return 'string';
	if (decType === 'number') return 'number';
	return 'boolean';
}

function parseJsExample(source: string, fallbackClassName: string) {
	const fieldRegex = /@Field\(\s*['"](\w+)['"](?:\s*,\s*(\d+))?\s*\)[\s\r\n]*([A-Za-z0-9_$]+)(?:\s*=|\s*;)/gm;
	const fields: FieldInfo[] = [];
	let m: RegExpExecArray | null;
	while ((m = fieldRegex.exec(source)) !== null) {
		const decType = m[1];
		const param = m[2];
		const name = m[3];
		let maxLen: number | undefined;
		let size: number;
		if (decType === 'string') {
			maxLen = param ? parseInt(param, 10) : 32;
			size = 1 + maxLen;
		} else if (decType === 'number') {
			size = 1;
		} else if (decType === 'boolean') {
			size = 1;
		} else {
			throw new Error('Unsupported Field type: ' + decType);
		}
		fields.push({ name, tsType: inferTypeFromDecorator(decType as FieldType), decType, param, maxLen, size });
	}
	return { className: fallbackClassName, fields };
}

function interfaceNameFrom(className: string) {
	if (/Dto$/i.test(className)) {
		return className.replace(/Dto$/i, 'DTO');
	}
	return className + 'DTO';
}

function generateCode(className: string, fields: FieldInfo[]) {
	const interfaceName = interfaceNameFrom(className);
	const lines: string[] = [];
	lines.push(`import { Buffer } from 'node:buffer';`);
	lines.push('');
	lines.push(`// Generated optimized contract for ${interfaceName} (object-view, no ` + '`new`' + `)`);
	lines.push(`// Layout: ${fields.map(f => {
		if (f.decType === 'string') return 'fixed-size strings (1 byte length + ' + f.maxLen + ' bytes)';
		return f.decType;
	}).join(', ')}`);
	lines.push('');
	lines.push(`export interface ${interfaceName} {`);
	fields.forEach(f => {
		lines.push(`  readonly ${f.name}: ${f.tsType};`);
	});
	lines.push(`}`);
	lines.push('');

	let off = 0;
	const offs: { name: string; constName: string; off: number; size: number; maxLen?: number }[] = [];
	for (const f of fields) {
		const constName = f.name.replace(/([A-Z])/g, '_$1').toUpperCase();
		offs.push({ name: f.name, constName, off, size: f.size, maxLen: f.maxLen });
		off += f.size;
	}
	lines.push(`// Offsets and sizes`);
	lines.push(`export const SIZE = ${off};`);
	offs.forEach(o => {
		lines.push(`export const OFF_${o.constName} = ${o.off};`);
	});
	lines.push('');

	lines.push(`// Fast readers/writers (monomorphic functions)`);
	for (const f of fields) {
		const cname = f.name.replace(/([A-Z])/g, '_$1').toUpperCase();
		const offConst = `OFF_${cname}`;
		if (f.decType === 'string') {
			const max = f.maxLen!;
			lines.push(`export function read${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0): string {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  const off = base + ${offConst};`);
			lines.push(`  const len = b.readUInt8(off);`);
			lines.push(`  return b.toString('utf8', off + 1, off + 1 + len);`);
			lines.push(`}`);
			lines.push(`export function write${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0, s: string): void {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  const off = base + ${offConst};`);
			lines.push(`  const len = Buffer.byteLength(s, 'utf8');`);
			lines.push(`  if (len > ${max}) throw new RangeError('${f.name} too long');`);
			lines.push(`  b.writeUInt8(len, off);`);
			lines.push(`  b.fill(0, off + 1, off + 1 + ${max});`);
			lines.push(`  b.write(s, off + 1, len, 'utf8');`);
			lines.push(`}`);
			lines.push('');
		} else if (f.decType === 'number') {
			lines.push(`export function read${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0): number {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  return b.readUInt8(base + ${offConst});`);
			lines.push(`}`);
			lines.push(`export function write${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0, v: number): void {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  b.writeUInt8(v, base + ${offConst});`);
			lines.push(`}`);
			lines.push('');
		} else if (f.decType === 'boolean') {
			lines.push(`export function read${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0): boolean {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  return b.readUInt8(base + ${offConst}) !== 0;`);
			lines.push(`}`);
			lines.push(`export function write${capitalize(f.name)}(buf: Buffer | Uint8Array, base = 0, v: boolean): void {`);
			lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
			lines.push(`  b.writeUInt8(v ? 1 : 0, base + ${offConst});`);
			lines.push(`}`);
			lines.push('');
		}
	}

	lines.push(`// Tuple type for writeToBuffer arguments (in order)`);
	const args = fields.map(f => `${f.name}: ${f.tsType}`).join(', ');
	lines.push(`export type WriteArgs = [${args}];`);
	lines.push('');

	lines.push(`// Proto with shared getters (no per-instance functions)`);
	lines.push(`const proto: any = Object.create(null);`);
	for (const f of fields) {
		lines.push(`Object.defineProperty(proto, '${f.name}', {`);
		lines.push(`  get() { return read${capitalize(f.name)}(this._buf, this._base); },`);
		lines.push(`  enumerable: true`);
		lines.push(`});`);
	}
	lines.push('');

	lines.push(`export function createDTO(buf: Buffer | Uint8Array, base = 0): ${interfaceName} {`);
	lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
	lines.push(`  return Object.create(proto, {`);
	lines.push(`    _buf: { value: b, writable: false, enumerable: false, configurable: false },`);
	lines.push(`    _base: { value: base, writable: false, enumerable: false, configurable: false }`);
	lines.push(`  }) as ${interfaceName};`);
	lines.push(`}`);
	lines.push('');

	lines.push(`export function writeToBuffer(buf: Buffer | Uint8Array, base = 0,`);
	lines.push(`  ${args}`);
	lines.push(`): Buffer | Uint8Array {`);
	lines.push(`  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf as Uint8Array);`);
	for (const f of fields) {
		lines.push(`  write${capitalize(f.name)}(b, base, ${f.name});`);
	}
	lines.push(`  return b;`);
	lines.push(`}`);
	lines.push('');

	lines.push(`// convenience: toObject (non-hotpath)`);
	lines.push(`export function toObject(buf: Buffer | Uint8Array, base = 0) {`);
	lines.push(`  return {`);
	fields.forEach((f, idx) => {
		const comma = idx === fields.length - 1 ? '' : ',';
		lines.push(`    ${f.name}: read${capitalize(f.name)}(buf, base)${comma}`);
	});
	lines.push(`  } as ${interfaceName};`);
	lines.push(`}`);
	lines.push('');

	return lines.join('\n');
}

export function compileFile(inputPath: string, outputPath?: string) {
	const src = fs.readFileSync(inputPath, 'utf8');
	const isTsExample = inputPath.endsWith('.example.ts');
	const isJsExample = inputPath.endsWith('.example.js');
	if (!isTsExample && !isJsExample) {
		throw new Error('Input file must end with .example.ts or .example.js');
	}

	const fallbackClassName = path.basename(inputPath).replace('.dto.example.ts', '').replace('.dto.example.js', '')
		.split(/[-_]/g)
		.map(capitalize)
		.join('') + 'Dto';
	const parsed = isTsExample ? parseExample(src) : parseJsExample(src, fallbackClassName);
	const dest = outputPath || inputPath.replace('.example.ts', '.ts').replace('.example.js', '.js');
	const code = generateCode(parsed.className, parsed.fields);
	fs.writeFileSync(dest, code, 'utf8');
	console.log('Generated:', dest);
}

export function compileAll(rootDir: string) {
	const generated: string[] = [];

	function walk(dir: string) {
		for (const name of fs.readdirSync(dir)) {
			const fullPath = path.join(dir, name);
			const stat = fs.statSync(fullPath);
			if (stat.isDirectory()) {
				walk(fullPath);
				continue;
			}
			if (name.endsWith('.dto.example.ts') || name.endsWith('.dto.example.js')) {
				compileFile(fullPath);
				generated.push(fullPath);
			}
		}
	}

	walk(rootDir);
	return generated;
}

if (require.main === module) {
	const args = process.argv.slice(2);
	if (args.length < 1) {
		console.error('Usage: ts-node dto.ts <input.example.ts|input.example.js|directory> [output]');
		process.exit(2);
	}
	const inputOrDir = path.resolve(process.cwd(), args[0]);
	const output = args[1] ? path.resolve(process.cwd(), args[1]) : undefined;
	const stat = fs.statSync(inputOrDir);
	if (stat.isDirectory()) {
		const generated = compileAll(inputOrDir);
		console.log('Generated files:', generated.length);
	} else {
		compileFile(inputOrDir, output);
	}
}
