import { validateEnvSecret } from '../common/utils/validate-env.util';

const positive = (value: string | undefined, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

export default () => ({
  database: {
    url: validateEnvSecret('DATABASE_URL', process.env.DATABASE_URL, 1),
    pool: positive(process.env.DATABASE_POOL, 10),
  },
  jwt: {
    secret: validateEnvSecret('JWT_SECRET', process.env.JWT_SECRET),
    expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || '15m',
    refreshDays: positive(process.env.REFRESH_TOKEN_DAYS, 7),
  },
  storage: {
    provider: process.env.STORAGE_PROVIDER || 'local',
    maxFileSize: positive(process.env.MAX_FILE_SIZE_MB, 10) * 1024 * 1024,
    localPath: process.env.LOCAL_STORAGE_PATH || './uploads',
    s3: {
      region: process.env.AWS_REGION,
      accessKeyId: process.env.AWS_S3_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_S3_KEY,
      bucket: process.env.AWS_S3_BUCKET,
    },
  },
});
