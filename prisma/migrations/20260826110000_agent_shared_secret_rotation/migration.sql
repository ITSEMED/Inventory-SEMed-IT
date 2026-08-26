-- CreateTable
CREATE TABLE "agent_shared_secrets" (
    "id" SERIAL NOT NULL,
    "secret" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_shared_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_shared_secrets_secret_key" ON "agent_shared_secrets"("secret");
