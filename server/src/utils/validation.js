/**
 * Checks whether a value is a non-null, non-array plain object.
 */
export const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Validates incoming Socket.IO event payloads before accessing properties.
 * Rejects null, arrays, and primitive values instead of coercing them.
 */
export const validateObjectPayload = (payload) => {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Invalid request payload. Expected a JSON object.',
      },
    };
  }
  return { ok: true, value: payload };
};
