export class ErrorHttp extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const falla = (status: number, mensaje: string): never => {
  throw new ErrorHttp(status, mensaje);
};
