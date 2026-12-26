-- Lets the Central Admin upload short videos for the public landing page. Safe to run more than once.
update storage.buckets set file_size_limit=52428800,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime']
  where id='landing-media';
