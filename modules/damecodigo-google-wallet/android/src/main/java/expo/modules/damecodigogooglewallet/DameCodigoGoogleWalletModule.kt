package expo.modules.damecodigogooglewallet

import android.app.Activity
import com.google.android.gms.pay.Pay
import com.google.android.gms.pay.PayApiAvailabilityStatus
import com.google.android.gms.pay.PayClient
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Puente mínimo a la Google Wallet API de Android (play-services-pay).
 * - isAvailable(): si este teléfono puede guardar pases (Google Play services + Wallet).
 * - savePassesJwt(jwt): abre la hoja nativa de Google Wallet con el JWT firmado por el
 *   servidor (POST /api/google-wallet/member-pass -> saveJwt). Resuelve "saved" o "canceled".
 */
class DameCodigoGoogleWalletModule : Module() {
  private val saveRequestCode = 7311
  private var pendingSave: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("DameCodigoGoogleWallet")

    AsyncFunction("isAvailable") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
      } else {
        Pay.getClient(activity)
          .getPayApiAvailabilityStatus(PayClient.RequestType.SAVE_PASSES)
          .addOnSuccessListener { status -> promise.resolve(status == PayApiAvailabilityStatus.AVAILABLE) }
          .addOnFailureListener { promise.resolve(false) }
      }
    }

    AsyncFunction("savePassesJwt") { jwt: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "No hay una pantalla activa para abrir Google Wallet", null)
      } else if (pendingSave != null) {
        promise.reject("E_BUSY", "Ya hay un guardado en Google Wallet en curso", null)
      } else {
        pendingSave = promise
        try {
          Pay.getClient(activity).savePassesJwt(jwt, activity, saveRequestCode)
        } catch (e: Exception) {
          pendingSave = null
          promise.reject("E_SAVE_ERROR", e.message ?: "No se pudo abrir Google Wallet", e)
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != saveRequestCode) return@OnActivityResult
      val promise = pendingSave ?: return@OnActivityResult
      pendingSave = null
      when (payload.resultCode) {
        Activity.RESULT_OK -> promise.resolve("saved")
        Activity.RESULT_CANCELED -> promise.resolve("canceled")
        PayClient.SavePassesResult.SAVE_ERROR -> {
          val message = payload.data?.getStringExtra(PayClient.EXTRA_API_ERROR_MESSAGE)
          promise.reject("E_SAVE_ERROR", message ?: "Google Wallet no pudo guardar la tarjeta", null)
        }
        else -> promise.reject("E_UNKNOWN", "Resultado inesperado de Google Wallet (${payload.resultCode})", null)
      }
    }
  }
}
