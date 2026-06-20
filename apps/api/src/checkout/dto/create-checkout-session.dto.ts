import { IsEmail, IsNotEmpty, IsObject, IsUUID } from 'class-validator';

export class CreateCheckoutSessionDto {
  @IsUUID()
  ebookId: string;

  // Values are validated dynamically against the ebook's variable
  // definitions in CheckoutService via buildZodSchema.
  @IsObject()
  @IsNotEmpty()
  storyVariables: Record<string, string>;

  @IsEmail()
  buyerEmail: string;
}
