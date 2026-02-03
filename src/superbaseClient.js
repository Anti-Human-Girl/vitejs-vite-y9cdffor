import { createClient } from '@supabase/supabase-js'

// REPLACE THESE WITH YOUR ACTUAL SUPABASE KEYS
const supabaseUrl = 'https://https://cixlkndfjszbxqdgfenf.supabase.co'
const supabaseAnonKey = ''sb_publishable_HvXja-Xz1zYE2k9lLNGm9Q_nCR-Zt2K

export const supabase = createClient(supabaseUrl, supabaseAnonKey)