'use client'

import AddTransactionModal from './AddTransactionModal'
import ToastContainer from './ToastContainer'
import { CloudSync } from '@/components/sync/CloudSync'

export default function CashProviders({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <AddTransactionModal />
      <ToastContainer />
      <CloudSync only="cash" />
    </>
  )
}
