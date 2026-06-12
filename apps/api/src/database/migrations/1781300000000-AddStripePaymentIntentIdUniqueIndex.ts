import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStripePaymentIntentIdUniqueIndex1781300000000 implements MigrationInterface {
  name = 'AddStripePaymentIntentIdUniqueIndex1781300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_order_stripePaymentIntentId" ON "order" ("stripePaymentIntentId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_order_stripePaymentIntentId"`,
    );
  }
}
