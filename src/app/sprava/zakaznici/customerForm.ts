import type { FollowUpDb } from '@/lib/quotes/followup';

/** Údaje do okna „Údaje zákazníka“. */
export interface CustomerForm {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  salutation: string | null;
  project: string | null;
  job_size: string | null;
}

export function loadCustomerForm(db: FollowUpDb, id: number): Promise<CustomerForm | null> {
  return db.prepare('SELECT id, name, email, phone, salutation, project, job_size FROM customers WHERE id = ?').bind(id).first<CustomerForm>();
}
