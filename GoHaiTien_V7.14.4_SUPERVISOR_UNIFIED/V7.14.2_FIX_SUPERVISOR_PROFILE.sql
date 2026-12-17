-- V7.14.2 - FIX PROFILE MISSING FOR SUPERVISOR LOGIN
-- Chạy trong Supabase > SQL Editor sau khi đã tạo user trong Authentication.
-- Thay AUTH_USER_UUID bằng User UID của tài khoản giám sát trong Authentication > Users.

DO $$
DECLARE
  v_user_id uuid := 'AUTH_USER_UUID'::uuid;
  v_email text;
  v_name text;
BEGIN
  SELECT email,
         COALESCE(NULLIF(raw_user_meta_data->>'name',''), email, 'Giám sát')
    INTO v_email, v_name
  FROM auth.users
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy User UID trong auth.users. Hãy kiểm tra lại AUTH_USER_UUID.';
  END IF;

  INSERT INTO public.profiles (id, name, email, role, active)
  VALUES (v_user_id, v_name, v_email, 'supervisor', true)
  ON CONFLICT (id) DO UPDATE
    SET role = 'supervisor',
        active = true,
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        name = COALESCE(NULLIF(public.profiles.name,''), EXCLUDED.name);
END $$;

-- Đảm bảo người dùng đọc được profile của chính mình.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles own or dispatcher read" ON public.profiles;
CREATE POLICY "profiles own or dispatcher read"
ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_dispatcher());

NOTIFY pgrst, 'reload schema';

-- Xác nhận kết quả (chạy riêng sau DO block nếu cần):
-- SELECT id, name, email, role, active FROM public.profiles WHERE id = 'AUTH_USER_UUID';
