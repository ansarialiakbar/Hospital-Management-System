import bcrypt from 'bcryptjs';
import type { Knex } from 'knex';

const INITIAL_SPECIALIZATIONS = [
  { name: 'Cardiology', slug: 'cardiology', description: 'Heart and cardiovascular care', icon: 'heart' },
  { name: 'Dermatology', slug: 'dermatology', description: 'Skin, hair, and nail conditions', icon: 'sparkles' },
  { name: 'General Medicine', slug: 'general-medicine', description: 'Primary adult medical care', icon: 'stethoscope' },
  { name: 'Orthopedics', slug: 'orthopedics', description: 'Bones, joints, and musculoskeletal care', icon: 'bone' },
  { name: 'Pediatrics', slug: 'pediatrics', description: 'Infant, child, and adolescent health', icon: 'baby' },
  { name: 'Neurology', slug: 'neurology', description: 'Brain and nervous system disorders', icon: 'brain' },
];

const INITIAL_SERVICES = [
  { name: 'General Consultation', description: 'Standard in-person clinical evaluation' },
  { name: 'Follow-up Consultation', description: 'Post-treatment review and progress check' },
  { name: 'Preventive Health Checkup', description: 'Routine screening and wellness review' },
];

export async function seed(knex: Knex): Promise<void> {
  await knex('specializations')
    .insert(INITIAL_SPECIALIZATIONS)
    .onConflict('slug')
    .ignore();

  await knex('services_catalog')
    .insert(INITIAL_SERVICES)
    .onConflict('name')
    .ignore();

  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@hms.local').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123456!';

  const existingAdmin = await knex('users').where({ email: adminEmail }).first();
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await knex('users').insert({
      email: adminEmail,
      password_hash: passwordHash,
      role: 'ADMIN',
      is_active: true,
      email_verified_at: knex.fn.now(),
    });
  }
}
