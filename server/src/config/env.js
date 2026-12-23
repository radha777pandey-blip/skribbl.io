import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (value) => {
  if (!value) {
    return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3001,
  clientOrigins: parseOrigins(process.env.CLIENT_ORIGIN),
  isProduction: process.env.NODE_ENV === 'production',
};
