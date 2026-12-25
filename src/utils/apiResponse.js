export function serializeBigInt(value) {
  if (typeof value === 'bigint') {
    if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(value);
    }
    return value.toString();
  }

  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Buffer.isBuffer(value)) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(serializeBigInt);
  }

  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = serializeBigInt(entry);
  }
  return output;
}

export function sendSuccess(
  res,
  { statusCode = 200, message = 'OK', data = null, meta = undefined } = {},
) {
  const payload = {
    success: true,
    message,
    data: serializeBigInt(data),
    ...(meta !== undefined ? { meta: serializeBigInt(meta) } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendPaginated(res, { message = 'OK ', data = [], meta }) {
  return sendSuccess(res, {
    statusCode: 200,
    message,
    data,
    meta,
  });
}
