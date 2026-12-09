export interface IntentoCredito {
  id: number
  fecha: string
  monto: number | null
  estado: 'pendiente' | 'pagado' | 'fallido' | 'expirado'
  referencia: string | null
  comprobante: string | null
  paymentUrl: string | null
  necesitaCodigo?: boolean
}
