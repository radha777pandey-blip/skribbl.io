import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (value, renderExternalUrl, isProduction) => {
  const origins = value
    ? value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : isProduction && renderExternalUrl
      ? []
      : ['http://localhost:5173', 'http://127.0.0.1:5173'];

  if (renderExternalUrl) {
    const normalized = renderExternalUrl.trim().replace(/\/+$/, '');
    if (normalized && !origins.includes(normalized)) {
      origins.push(normalized);
    }
  }

  return origins;
};

const isProduction = process.env.NODE_ENV === 'production';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3001,
  clientOrigins: parseOrigins(
    process.env.CLIENT_ORIGIN,
    process.env.RENDER_EXTERNAL_URL,
    isProduction
  ),
  isProduction,
};
