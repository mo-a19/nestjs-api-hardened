import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

/** A page position that the client passes back without looking inside. */
export function encodeCursor(id: string): string {
  return Buffer.from(id).toString('base64url');
}

export function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf-8');
  if (!isUUID(id)) throw new BadRequestException('The cursor is not valid');
  return id;
}
