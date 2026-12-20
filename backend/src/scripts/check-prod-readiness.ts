import { env, validateProductionReadiness } from '../config/env';

const report = validateProductionReadiness(env);

console.log('HMS Backend Production Readiness Check');
console.log('--------------------------------------');
console.log(`NODE_ENV: ${env.NODE_ENV}`);
console.log(`RAZORPAY_MODE: ${env.RAZORPAY_MODE}`);
console.log(`COOKIE_SECURE: ${env.COOKIE_SECURE}`);
console.log(`DATABASE_SSL: ${env.DATABASE_SSL}`);
console.log(`SMS_PROVIDER: ${env.SMS_PROVIDER}`);
console.log(`WHATSAPP_PROVIDER: ${env.WHATSAPP_PROVIDER}`);

if (report.warnings.length > 0) {
  console.warn('\nWarnings:');
  for (const warning of report.warnings) {
    console.warn(`- [WARN] ${warning}`);
  }
}

if (report.errors.length > 0) {
  console.error('\nBlocking Errors:');
  for (const error of report.errors) {
    console.error(`- [ERROR] ${error}`);
  }
  process.exit(1);
}

console.log('\nStatus: READY (all blocking security checks passed).');
