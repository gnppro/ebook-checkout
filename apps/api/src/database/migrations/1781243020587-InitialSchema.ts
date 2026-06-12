import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1781243020587 implements MigrationInterface {
  name = 'InitialSchema1781243020587';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "ebook" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "slug" character varying NOT NULL, "title" character varying NOT NULL, "description" text NOT NULL, "coverImageUrl" character varying NOT NULL, "pdfTemplatePath" character varying NOT NULL, "priceInCents" integer NOT NULL, "currency" character varying(3) NOT NULL DEFAULT 'usd', "variables" jsonb NOT NULL DEFAULT '[]', "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_3513e565b51876d213c28fcd776" UNIQUE ("slug"), CONSTRAINT "PK_115c61ca84a8b041c0b32f64867" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."order_status_enum" AS ENUM('pending_payment', 'payment_confirmed', 'pdf_processing', 'pdf_ready', 'pdf_failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "order" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "orderToken" character varying(32) NOT NULL, "buyerEmail" character varying NOT NULL, "ebookId" uuid NOT NULL, "storyVariables" jsonb NOT NULL DEFAULT '{}', "stripePaymentIntentId" character varying NOT NULL, "stripeChargeId" character varying, "amountTotal" integer NOT NULL, "currency" character varying(3) NOT NULL, "status" "public"."order_status_enum" NOT NULL DEFAULT 'pending_payment', "pdfKey" character varying, "pdfSignedUrl" text, "pdfSignedUrlExpiresAt" TIMESTAMP WITH TIME ZONE, "downloadCount" integer NOT NULL DEFAULT '0', "maxDownloads" integer NOT NULL DEFAULT '10', "receiptEmailSentAt" TIMESTAMP WITH TIME ZONE, "downloadEmailSentAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1031171c13130102495201e3e20" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_48772b957013c5c9a59d13830b" ON "order"  ("orderToken") `,
    );
    await queryRunner.query(
      `ALTER TABLE "order" ADD CONSTRAINT "FK_e6937e7dfabd36a0115b3768781" FOREIGN KEY ("ebookId") REFERENCES "ebook"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "order" DROP CONSTRAINT "FK_e6937e7dfabd36a0115b3768781"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_48772b957013c5c9a59d13830b"`,
    );
    await queryRunner.query(`DROP TABLE "order"`);
    await queryRunner.query(`DROP TYPE "public"."order_status_enum"`);
    await queryRunner.query(`DROP TABLE "ebook"`);
  }
}
