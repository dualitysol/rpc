/**
 * @layra/rpc — @Dto() & @Field() decorators
 *
 * ── Usage ────────────────────────────────────────────────────
 *
 *   @Dto()
 *   class CreateUserDto {
 *     @Field('string', 32)  firstName!: string;
 *     @Field('string', 32)  lastName!: string;
 *     @Field('number')      age!: number;
 *     @Field('string', 32)  email!: string;
 *     @Field('string', 32)  password!: string;
 *     @Field('boolean')     active!: boolean;
 *   }
 *
 * ── What happens ─────────────────────────────────────────────
 *   @Dto()    → allocates metadata storage on the class constructor
 *   @Field()  → appends { name, type, maxLen } to the metadata
 *
 *   Later, getDtoMetadata(CreateUserDto) returns:
 *   { className, size, fields, offsets } — ready for code generation.
 *
 * ── How it's different from reflect-metadata ─────────────────
 *   Uses plain symbols (Symbol.for) — zero dependencies,
 *   no polyfills, works in any runtime that supports Symbol.
 */

import { Buffer } from 'node:buffer';

// ── Types ────────────────────────────────────────────────────

export type FieldType = 'string' | 'number' | 'boolean';

export interface FieldDef {
  name: string;
  type: FieldType;
  maxLen?: number;
}

export interface DtoMetadata {
  className: string;
  size: number;
  fields: FieldDef[];
  offsets: Record<string, number>;
}

// ── Symbols ───────────────────────────────────────────────────

const DTO_FIELDS = Symbol.for('layra:dto:fields');

// ── @Dto() class decorator ────────────────────────────────────

export function Dto(): ClassDecorator {
  return (target: any) => {
    if (!Object.prototype.hasOwnProperty.call(target, DTO_FIELDS)) {
      Object.defineProperty(target, DTO_FIELDS, {
        value: [] as FieldDef[],
        enumerable: false,
        configurable: false,
        writable: false,
      });
    }
  };
}

// ── @Field() property decorator ───────────────────────────────

export function Field(type: FieldType, maxLen?: number) {
  return function (target: any, context: ClassFieldDecoratorContext): void {
    const fieldName = String(context.name);

    context.addInitializer(function (this: any) {
      const ctor = this.constructor;

      if (!Object.prototype.hasOwnProperty.call(ctor, DTO_FIELDS)) {
        Object.defineProperty(ctor, DTO_FIELDS, {
          value: [] as FieldDef[],
          enumerable: false,
          configurable: false,
          writable: false,
        });
      }

      const fields: FieldDef[] = (ctor as any)[DTO_FIELDS];
      if (!fields.some((f: FieldDef) => f.name === fieldName)) {
        fields.push({ name: fieldName, type, maxLen });
      }
    });
  };
}

// ── Metadata accessors ────────────────────────────────────────

export function getDtoFields(ctor: any): readonly FieldDef[] {
  const fields = (ctor as any)?.[DTO_FIELDS] as FieldDef[] | undefined;
  return fields ?? [];
}

export function getDtoMetadata(ctor: any): DtoMetadata {
  const fields = getDtoFields(ctor);
  const offsets: Record<string, number> = {};
  let offset = 0;

  for (const field of fields) {
    offsets[field.name] = offset;
    switch (field.type) {
      case 'string': {
        const maxLen = field.maxLen ?? 32;
        offset += 1 + maxLen;
        break;
      }
      case 'number':
      case 'boolean':
        offset += 1;
        break;
    }
  }

  return {
    className: ctor.name || 'UnknownDto',
    size: offset,
    fields: [...fields],
    offsets,
  };
}

// ── Runtime helpers ───────────────────────────────────────────

function isBuf(buf: Buffer | Uint8Array): buf is Buffer {
  return Buffer.isBuffer(buf);
}

export function readFieldString(
  buf: Buffer | Uint8Array, offset: number
): string {
  const b = isBuf(buf) ? buf : Buffer.from(buf);
  const len = b.readUInt8(offset);
  return b.toString('utf8', offset + 1, offset + 1 + len);
}

export function writeFieldString(
  buf: Buffer | Uint8Array, offset: number,
  value: string, maxLen: number
): void {
  const b = isBuf(buf) ? buf : Buffer.from(buf);
  const len = Buffer.byteLength(value, 'utf8');
  if (len > maxLen) throw new RangeError(
    `String exceeds max ${maxLen} bytes (got ${len})`
  );
  b.writeUInt8(len, offset);
  b.fill(0, offset + 1, offset + 1 + maxLen);
  b.write(value, offset + 1, len, 'utf8');
}

export function readFieldSlice(
  buf: Buffer | Uint8Array, offset: number
): Buffer {
  const b = isBuf(buf) ? buf : Buffer.from(buf);
  const len = b.readUInt8(offset);
  return b.subarray(offset + 1, offset + 1 + len) as Buffer;
}
