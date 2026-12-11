package expo.modules.tanquetracking

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

object GaugeBitmaps {

  fun createFuelGaugeBitmap(liters: Double, capacity: Double, reserve: Double): Bitmap {
    val w = 400
    val h = 200
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    canvas.drawColor(Color.TRANSPARENT)

    val fraction = if (capacity > 0) (liters / capacity).coerceIn(0.0, 1.0) else 0.0
    val isReserve = liters <= reserve
    val isEmpty = liters <= 0.1

    val cx = w / 2f
    val cy = h * 0.85f
    val radius = min(w / 2f, cy) - 30f
    val stroke = 28f

    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      color = Color.parseColor("#334155")
      strokeCap = Paint.Cap.ROUND
    }
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      strokeCap = Paint.Cap.ROUND
      color = when {
        isEmpty -> Color.parseColor("#ef4444")
        isReserve -> Color.parseColor("#f59e0b")
        else -> Color.parseColor("#22c55e")
      }
    }
    val needlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 6f
      strokeCap = Paint.Cap.ROUND
      color = fillPaint.color
    }
    val centerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = fillPaint.color
    }

    val rect = RectF(cx - radius, cy - radius, cx + radius, cy + radius)
    canvas.drawArc(rect, 180f, 180f, false, trackPaint)
    val sweep = (fraction * 180.0).toFloat()
    if (sweep > 0f) {
      canvas.drawArc(rect, 180f, sweep, false, fillPaint)
    }
    val angleDeg = (180.0 - fraction * 180.0)
    val angleRad = Math.toRadians(angleDeg)
    val innerR = radius * 0.2f
    val outerR = radius - stroke / 2f - 4f
    val x1 = cx + (innerR * cos(angleRad)).toFloat()
    val y1 = cy - (innerR * sin(angleRad)).toFloat()
    val x2 = cx + (outerR * cos(angleRad)).toFloat()
    val y2 = cy - (outerR * sin(angleRad)).toFloat()
    canvas.drawLine(x1, y1, x2, y2, needlePaint)
    canvas.drawCircle(cx, cy, 14f, centerPaint)
    canvas.drawCircle(
      cx, cy, 6f,
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0b1120")
        style = Paint.Style.FILL
      }
    )
    return bmp
  }

  fun createSpeedGaugeBitmap(speedKmh: Double?, maxKmh: Int = 160): Bitmap {
    val w = 400
    val h = 200
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    canvas.drawColor(Color.TRANSPARENT)

    val raw = if (speedKmh != null && speedKmh.isFinite() && speedKmh >= 0) speedKmh else 0.0
    val fraction = (raw / maxKmh).coerceIn(0.0, 1.0)

    val cx = w / 2f
    val cy = h * 0.85f
    val radius = min(w / 2f, cy) - 30f
    val stroke = 28f

    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      color = Color.parseColor("#334155")
      strokeCap = Paint.Cap.ROUND
    }
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      strokeCap = Paint.Cap.ROUND
      color = Color.parseColor("#93c5fd") // neutro (info/accent)
    }
    val needlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 6f
      strokeCap = Paint.Cap.ROUND
      color = fillPaint.color
    }
    val centerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = fillPaint.color
    }
    val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 3f
      color = Color.parseColor("#4b5563")
      strokeCap = Paint.Cap.ROUND
    }

    val rect = RectF(cx - radius, cy - radius, cx + radius, cy + radius)
    canvas.drawArc(rect, 180f, 180f, false, trackPaint)
    val sweep = (fraction * 180.0).toFloat()
    if (sweep > 0f) {
      canvas.drawArc(rect, 180f, sweep, false, fillPaint)
    }

    // Ticks at 0/40/80/120/160
    val ticks = listOf(0, 40, 80, 120, 160)
    for (t in ticks) {
      val a = 180.0 - (t.toDouble() / maxKmh) * 180.0
      val rad = Math.toRadians(a)
      val innerR = radius - stroke / 2f - 4f
      val outerR = radius - stroke / 2f - 16f
      val x1 = cx + (innerR * cos(rad)).toFloat()
      val y1 = cy - (innerR * sin(rad)).toFloat()
      val x2 = cx + (outerR * cos(rad)).toFloat()
      val y2 = cy - (outerR * sin(rad)).toFloat()
      canvas.drawLine(x1, y1, x2, y2, tickPaint)
    }

    val angleDeg = (180.0 - fraction * 180.0)
    val angleRad = Math.toRadians(angleDeg)
    val innerR = radius * 0.2f
    val outerR = radius - stroke / 2f - 4f
    val x1 = cx + (innerR * cos(angleRad)).toFloat()
    val y1 = cy - (innerR * sin(angleRad)).toFloat()
    val x2 = cx + (outerR * cos(angleRad)).toFloat()
    val y2 = cy - (outerR * sin(angleRad)).toFloat()
    canvas.drawLine(x1, y1, x2, y2, needlePaint)
    canvas.drawCircle(cx, cy, 14f, centerPaint)
    canvas.drawCircle(
      cx, cy, 6f,
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0b1120")
        style = Paint.Style.FILL
      }
    )
    return bmp
  }
}
