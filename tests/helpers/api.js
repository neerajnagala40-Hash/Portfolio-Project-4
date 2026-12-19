// Helpers for API tests: register an applicant and get a token.
export const applicantData = { name: 'Asha Applicant', email: 'asha@example.com', password: 'password123', skills: ['Node.js', 'MongoDB'] };

export async function registerApplicant(client, overrides = {}) {
  const response = await client.post('/api/auth/register', { json: { ...applicantData, ...overrides } });
  if (response.status !== 201) throw new Error(`Applicant registration failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
}
