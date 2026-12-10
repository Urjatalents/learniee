import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";
import path from "path";
import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  UsernameExistsException,
} from "@aws-sdk/client-cognito-identity-provider";

const url = process.env.DATABASE_URL || "";
if (!url.includes("learniee-test-db")) {
  console.error("ABORT: DATABASE_URL is not the TEST database.");
  process.exit(1);
}
const PASS = process.env.E2E_PASS!;
const POOL = process.env.COGNITO_USER_POOL_ID!;
if (!PASS || !POOL) throw new Error("Need E2E_PASS and COGNITO_USER_POOL_ID");

const cog = new CognitoIdentityProviderClient({ region: process.env.AWS_REGION });
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: url,
    ssl: {
      ca: readFileSync(path.join(process.cwd(), "certs/rds-global-bundle.pem")).toString(),
      rejectUnauthorized: true,
    },
  }),
});

async function cognitoUser(email: string, role: string, first: string, last: string) {
  try {
    await cog.send(new AdminCreateUserCommand({
      UserPoolId: POOL, Username: email, MessageAction: "SUPPRESS",
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "email_verified", Value: "true" },
        { Name: "given_name", Value: first },
        { Name: "family_name", Value: last },
        { Name: "custom:role", Value: role },
      ],
    }));
  } catch (e) {
    if (!(e instanceof UsernameExistsException)) throw e;
  }
  await cog.send(new AdminSetUserPasswordCommand({
    UserPoolId: POOL, Username: email, Password: PASS, Permanent: true,
  }));
  const u = await cog.send(new AdminGetUserCommand({ UserPoolId: POOL, Username: email }));
  return u.UserAttributes!.find((a) => a.Name === "sub")!.Value!;
}

async function main() {
  // Admin
  const aEmail = "e2e-admin@example.com";
  const aSub = await cognitoUser(aEmail, "admin", "E2E", "Admin");
  await prisma.admin.upsert({
    where: { cognitoId: aSub }, update: {},
    create: { cognitoId: aSub, email: aEmail, firstName: "E2E", lastName: "Admin" },
  });

  // Teacher (approved, onboarding done)
  const tEmail = "e2e-teacher@example.com";
  const tSub = await cognitoUser(tEmail, "teacher", "E2E", "Teacher");
  const teacher = await prisma.teacher.upsert({
    where: { cognitoId: tSub }, update: { approvalStatus: "APPROVED", onboardingStatus: "COMPLETED" },
    create: {
      cognitoId: tSub, email: tEmail, firstName: "E2E", lastName: "Teacher",
      phone: "+919000000001", country: "India", city: "Mumbai",
      approvalStatus: "APPROVED", onboardingStatus: "COMPLETED", currentStep: 3,
    },
  });
  await prisma.teacherProfessional.upsert({
    where: { teacherId: teacher.id }, update: {},
    create: { teacherId: teacher.id, qualifications: "MSc", overallExperience: "5 years", comfortableLanguage: "English" },
  });

  // Parent + child (onboarding done)
  const pEmail = "e2e-parent@example.com";
  const pSub = await cognitoUser(pEmail, "parent", "E2E", "Parent");
  const parent = await prisma.parentProfile.upsert({
    where: { cognitoSub: pSub }, update: { onboardingComplete: true },
    create: {
      cognitoSub: pSub, email: pEmail, firstName: "E2E", lastName: "Parent",
      phone: "+919000000002", country: "India", nriOrIndian: "Indian", city: "Mumbai",
      onboardingComplete: true,
    },
  });
  if ((await prisma.student.count({ where: { parentId: parent.id } })) === 0) {
    await prisma.student.create({
      data: { parentId: parent.id, firstName: "Test", lastName: "Kid", age: 12, standard: "Grade 8", board: "CBSE" },
    });
  }

  // Wallet: top up to a fixed balance so E2E enrollments can be paid from it.
  const TARGET = 50000;
  const wallet = await prisma.wallet.upsert({
    where: { parentId: parent.id }, update: {},
    create: { parentId: parent.id, balance: 0 },
  });
  const have = Number(wallet.balance);
  if (have < TARGET) {
    const add = TARGET - have;
    await prisma.$transaction([
      prisma.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: add } } }),
      prisma.walletTransaction.create({
        data: {
          walletId: wallet.id, type: "CREDIT", amount: add, balanceAfter: TARGET,
          reason: "E2E test top-up", referenceType: "E2E_SEED",
        },
      }),
    ]);
  }
  console.log(`Wallet balance: ${Math.max(have, TARGET)}`);

  console.log("\nOK. Logins (password = E2E_PASS):");
  console.log(" admin  ", aEmail);
  console.log(" teacher", tEmail);
  console.log(" parent ", pEmail);
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); }).finally(() => prisma.$disconnect());
