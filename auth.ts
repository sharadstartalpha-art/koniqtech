
import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import bcrypt from "bcryptjs"

import prisma from "@/shared/lib/prisma"

export const {
  handlers,
  auth,
  signIn,
  signOut,
} = NextAuth({
  secret: process.env.AUTH_SECRET,

  trustHost: true,

  session: {
    strategy: "jwt",
  },

  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },

      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        const email = String(credentials.email)
          .trim()
          .toLowerCase()

        const password = String(credentials.password)

        /*
        ==================================================
        1. INTERNAL KONIQTECH USER AUTHENTICATION
        ==================================================
        */

        const user = await prisma.user.findUnique({
          where: { email },

          include: {
            organization: {
              include: {
                subscriptions: true,
              },
            },

            organizationRole: {
              include: {
                permissions: true,
              },
            },

            employee: {
              include: {
                role: true,
              },
            },
          },
        })

        if (user) {
          const validPassword = await bcrypt.compare(
            password,
            user.passwordHash
          )

          if (!validPassword) {
            return null
          }

          if (
            String(user.status).trim().toLowerCase() !== "active"
          ) {
            return null
          }

          const subscriptionPlan =
            user.organization.subscriptions &&
            user.organization.subscriptions.status === "active"
              ? user.organization.subscriptions.plan
              : user.organization.plan

          return {
            id: user.id,
            email: user.email,
            name: user.name,

            role: user.role,
            orgId: user.orgId,
            status: user.status,

            organizationRole: user.organizationRole?.name ?? null,

            employeeRole: user.employee?.role?.name ?? null,
            employeeId: user.employee?.id ?? null,

            isInternalEmployee: Boolean(user.employee),

            subscriptionPlan,
            industry: user.organization.industry,

            accountType: "internal" as const,

            partnerAccountId: null,
            partnerId: null,
            partnerMemberId: null,
            partnerRole: null,
          }
        }

        /*
        ==================================================
        2. INDEPENDENT PARTNER ACCOUNT AUTHENTICATION
        ==================================================
        */

        const partnerAccount =
          await prisma.partnerAccount.findUnique({
            where: { email },

            include: {
              membership: {
                include: {
                  partner: {
                    select: {
                      id: true,
                      name: true,
                      status: true,
                    },
                  },
                },
              },
            },
          })

        if (!partnerAccount) {
          return null
        }

        const validPartnerPassword = await bcrypt.compare(
          password,
          partnerAccount.passwordHash
        )

        if (!validPartnerPassword) {
          return null
        }

        if (
          partnerAccount.status.trim().toLowerCase() !== "active"
        ) {
          return null
        }

        const membership = partnerAccount.membership

        if (
          !membership ||
          membership.status.trim().toLowerCase() !== "active" ||
          membership.partner.status.trim().toLowerCase() !== "active"
        ) {
          return null
        }

        /*
        ==================================================
        3. RETURN PARTNER AUTHENTICATED ACCOUNT
        ==================================================
        */

        return {
          id: partnerAccount.id,
          email: partnerAccount.email,
          name: partnerAccount.name,

          // Partner accounts are not platform administrators.
          role: "user" as const,

          // Partner accounts do not belong to a customer organization.
          orgId: "",

          status: partnerAccount.status,

          organizationRole: null,
          employeeRole: null,
          employeeId: null,

          isInternalEmployee: false,

          subscriptionPlan: null,
          industry: null,

          accountType: "partner" as const,

          partnerAccountId: partnerAccount.id,
          partnerId: membership.partnerId,
          partnerMemberId: membership.id,
          partnerRole: membership.memberRole,
        }
      },
    }),
  ],

  callbacks: {
    /*
    ==================================================
    JWT CALLBACK
    ==================================================
    */

    async jwt({ token, user }) {
      if (user) {
        token.id = user.id

        token.role = user.role
        token.orgId = user.orgId
        token.status = user.status

        token.organizationRole = user.organizationRole
        token.employeeRole = user.employeeRole
        token.employeeId = user.employeeId

        token.isInternalEmployee = user.isInternalEmployee

        token.subscriptionPlan = user.subscriptionPlan
        token.industry = user.industry

        token.accountType = user.accountType

        token.partnerAccountId = user.partnerAccountId
        token.partnerId = user.partnerId
        token.partnerMemberId = user.partnerMemberId
        token.partnerRole = user.partnerRole
      }

      return token
    },

    /*
    ==================================================
    SESSION CALLBACK
    ==================================================
    */

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string

        session.user.role = token.role as any
        session.user.orgId = token.orgId as string
        session.user.status = String(token.status ?? "inactive")

        session.user.organizationRole =
          token.organizationRole as string | null

        session.user.employeeRole =
          token.employeeRole as string | null

        session.user.employeeId =
          token.employeeId as string | null

        session.user.isInternalEmployee =
          Boolean(token.isInternalEmployee)

        session.user.subscriptionPlan =
          token.subscriptionPlan as any

        session.user.industry =
          token.industry as string | null

        session.user.accountType =
          token.accountType as "internal" | "partner" | undefined

        session.user.partnerAccountId =
          token.partnerAccountId as string | null

        session.user.partnerId =
          token.partnerId as string | null

        session.user.partnerMemberId =
          token.partnerMemberId as string | null

        session.user.partnerRole =
          token.partnerRole as string | null
      }

      return session
    },
  },

  pages: {
    signIn: "/login",
  },
})
