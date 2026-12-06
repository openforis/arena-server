-- ISO 3166-1 alpha-2 code of the country of the IP address of the latest use of the app in the day (DB-IP)
ALTER TABLE user_app_usage ADD COLUMN country VARCHAR(2) NULL;
