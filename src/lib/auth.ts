import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authConfig } from "./auth.config";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const email = parsed.data.email.toLowerCase().trim();
        const [record] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!record || !record.active) return null;

        const valid = await bcrypt.compare(
          parsed.data.password,
          record.passwordHash,
        );
        if (!valid) return null;

        return {
          id: record.id,
          email: record.email,
          name: `${record.firstName} ${record.lastName}`,
          role: record.role,
          firstName: record.firstName,
          lastName: record.lastName,
        };
      },
    }),
  ],
});
