import { applyDecorators } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import { z } from 'zod';
export function schemaOf(s: z.ZodTypeAny): any {
  const d = s._def;
  switch (d.typeName) {
    case 'ZodEffects':
      return schemaOf(d.schema);
    case 'ZodDefault':
    case 'ZodOptional':
      return schemaOf(d.innerType);
    case 'ZodNullable':
      return { ...schemaOf(d.innerType), nullable: true };
    case 'ZodObject': {
      const shape = s instanceof z.ZodObject ? s.shape : {},
        required = Object.keys(shape).filter((k) => !shape[k].isOptional());
      return {
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(shape).map(([k, v]) => [k, schemaOf(v as z.ZodTypeAny)]),
        ),
        required,
        additionalProperties: d.unknownKeys !== 'strict',
      };
    }
    case 'ZodString':
      return {
        type: 'string',
        ...(d.checks?.some((c: any) => c.kind === 'uuid') ? { format: 'uuid' } : {}),
      };
    case 'ZodNumber':
      return { type: d.checks?.some((c: any) => c.kind === 'int') ? 'integer' : 'number' };
    case 'ZodBoolean':
      return { type: 'boolean' };
    case 'ZodEnum':
      return { type: 'string', enum: d.values };
    case 'ZodLiteral':
      return { type: typeof d.value, enum: [d.value] };
    case 'ZodArray':
      return { type: 'array', items: schemaOf(d.type) };
    case 'ZodTuple':
      return {
        type: 'array',
        items: { oneOf: d.items.map(schemaOf) },
        minItems: d.items.length,
        maxItems: d.items.length,
      };
    case 'ZodUnion':
      return { oneOf: d.options.map(schemaOf) };
    case 'ZodRecord':
      return { type: 'object', additionalProperties: schemaOf(d.valueType) };
    default:
      return {};
  }
}
export const BodySchema = (schema: z.ZodTypeAny) =>
  applyDecorators(ApiBody({ schema: schemaOf(schema) }));
