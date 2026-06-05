// Mock untuk @next-auth/prisma-adapter — digunakan saat unit test
// Adapter tidak dibutuhkan di test karena kita hanya test logika authenticateUser
export const PrismaAdapter = () => ({})
