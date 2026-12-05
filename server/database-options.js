export function databaseConnectionOptions(connectionString, encodedCertificate) {
  if (!encodedCertificate) return { connectionString };

  const ca = Buffer.from(encodedCertificate, 'base64').toString('utf8');
  if (!ca.includes('-----BEGIN CERTIFICATE-----') || !ca.includes('-----END CERTIFICATE-----')) {
    throw new Error('SUPABASE_DB_CA_CERT_BASE64 must contain a base64-encoded PEM certificate.');
  }

  const url = new URL(connectionString);
  // URL SSL options take precedence over the explicit TLS settings in node-postgres.
  for (const option of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    url.searchParams.delete(option);
  }
  return {
    connectionString: url.toString(),
    ssl: { ca, rejectUnauthorized: true },
  };
}
