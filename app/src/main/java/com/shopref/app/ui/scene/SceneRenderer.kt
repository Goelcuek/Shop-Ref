package com.shopref.app.ui.scene

import android.graphics.Bitmap
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.util.Log
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import com.shopref.core.scene.Camera
import com.shopref.core.scene.SceneModel
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import kotlin.math.pow

/**
 * Draws a scene into a picture with OpenGL ES 3 on its own thread. The view is still, so nothing
 * runs between changes. Returns null when the device cannot draw it; the app works without it.
 */
object SceneRenderer {
    private val thread = Executors.newSingleThreadExecutor { Thread(it, "scene").apply { isDaemon = true } }.asCoroutineDispatcher()
    private var context: Gl? = null
    private var failures = 0

    /** [toolOnly] leaves out the workpiece, for the tool picker. [sky] and [ground] are 0xRRGGBB. */
    suspend fun render(model: SceneModel, camera: Camera, width: Int, height: Int, sky: Int, ground: Int, toolOnly: Boolean = false): ImageBitmap? =
        withContext(thread) {
            if (failures > 2 || width <= 0 || height <= 0) return@withContext null
            try {
                val gl = context ?: Gl().also { context = it }
                gl.draw(model, camera, width, height, sky, ground, toolOnly).asImageBitmap().also { failures = 0 }
            } catch (e: RuntimeException) {
                // Also covers a context lost while the app was in the background: the next call starts afresh.
                Log.w("SceneRenderer", "3D view unavailable", e)
                failures++
                context?.release()
                context = null
                null
            }
        }
}

private class Gl {
    private val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    private var context: EGLContext = EGL14.EGL_NO_CONTEXT
    private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
    private val program: Int
    private val vertexArray = IntArray(1)
    private val vertexBuffer = IntArray(1)
    private var loaded: SceneModel? = null

    init {
        val version = IntArray(2)
        check(EGL14.eglInitialize(display, version, 0, version, 1)) { "eglInitialize" }
        val configs = arrayOfNulls<EGLConfig>(1)
        val count = IntArray(1)
        val wanted = intArrayOf(
            EGL14.EGL_RENDERABLE_TYPE, 0x40, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_NONE,
        )
        check(EGL14.eglChooseConfig(display, wanted, 0, configs, 0, 1, count, 0) && count[0] > 0) { "no OpenGL ES 3 configuration" }
        context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0)
        surface = EGL14.eglCreatePbufferSurface(display, configs[0], intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
        check(EGL14.eglMakeCurrent(display, surface, surface, context)) { "eglMakeCurrent" }
        program = GLES30.glCreateProgram()
        for ((type, source) in listOf(GLES30.GL_VERTEX_SHADER to VERTEX, GLES30.GL_FRAGMENT_SHADER to FRAGMENT)) {
            val shader = GLES30.glCreateShader(type)
            GLES30.glShaderSource(shader, source)
            GLES30.glCompileShader(shader)
            val ok = IntArray(1)
            GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { GLES30.glGetShaderInfoLog(shader) }
            GLES30.glAttachShader(program, shader)
        }
        GLES30.glBindAttribLocation(program, 0, "p")
        GLES30.glBindAttribLocation(program, 1, "n")
        GLES30.glLinkProgram(program)
        val linked = IntArray(1)
        GLES30.glGetProgramiv(program, GLES30.GL_LINK_STATUS, linked, 0)
        check(linked[0] != 0) { GLES30.glGetProgramInfoLog(program) }
        GLES30.glGenVertexArrays(1, vertexArray, 0)
        GLES30.glGenBuffers(1, vertexBuffer, 0)
    }

    private fun load(model: SceneModel) {
        val data = ByteBuffer.allocateDirect(model.parts.sumOf { it.vertices.size } * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        model.parts.forEach { data.put(it.vertices) }
        data.position(0)
        GLES30.glBindVertexArray(vertexArray[0])
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vertexBuffer[0])
        GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, data.capacity() * 4, data, GLES30.GL_STATIC_DRAW)
        GLES30.glEnableVertexAttribArray(0)
        GLES30.glVertexAttribPointer(0, 3, GLES30.GL_FLOAT, false, 24, 0)
        GLES30.glEnableVertexAttribArray(1)
        GLES30.glVertexAttribPointer(1, 3, GLES30.GL_FLOAT, false, 24, 12)
        loaded = model
    }

    fun draw(model: SceneModel, camera: Camera, width: Int, height: Int, sky: Int, ground: Int, toolOnly: Boolean): Bitmap {
        check(EGL14.eglMakeCurrent(display, surface, surface, context)) { "context lost" }
        if (loaded !== model) load(model)
        // Smooth edges: draw with four samples per pixel, then resolve into a plain buffer.
        val frames = IntArray(2)
        val buffers = IntArray(3)
        GLES30.glGenFramebuffers(2, frames, 0)
        GLES30.glGenRenderbuffers(3, buffers, 0)
        try {
            fun storage(index: Int, samples: Int, format: Int, attachment: Int) {
                GLES30.glBindRenderbuffer(GLES30.GL_RENDERBUFFER, buffers[index])
                GLES30.glRenderbufferStorageMultisample(GLES30.GL_RENDERBUFFER, samples, format, width, height)
                GLES30.glFramebufferRenderbuffer(GLES30.GL_FRAMEBUFFER, attachment, GLES30.GL_RENDERBUFFER, buffers[index])
            }
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, frames[1])
            storage(2, 0, GLES30.GL_RGBA8, GLES30.GL_COLOR_ATTACHMENT0)
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, frames[0])
            storage(0, 4, GLES30.GL_RGBA8, GLES30.GL_COLOR_ATTACHMENT0)
            storage(1, 4, GLES30.GL_DEPTH_COMPONENT24, GLES30.GL_DEPTH_ATTACHMENT)
            check(GLES30.glCheckFramebufferStatus(GLES30.GL_FRAMEBUFFER) == GLES30.GL_FRAMEBUFFER_COMPLETE) { "framebuffer" }

            GLES30.glViewport(0, 0, width, height)
            GLES30.glEnable(GLES30.GL_DEPTH_TEST)
            GLES30.glClearColor(0f, 0f, 0f, 0f)
            GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)
            GLES30.glUseProgram(program)
            GLES30.glBindVertexArray(vertexArray[0])
            // Bitmaps start at the top row, OpenGL at the bottom one: draw upside down.
            val matrix = camera.matrix.copyOf()
            for (k in 1..13 step 4) matrix[k] = -matrix[k]
            GLES30.glUniformMatrix4fv(at("vp"), 1, false, matrix, 0)
            vec("eye", camera.eye)
            vec("marks", model.marks)
            vec("shadow", if (toolOnly) DoubleArray(3) else model.shadow)
            vec("sky", linear(sky))
            vec("ground", linear(ground))
            var first = 0
            for (part in model.parts) {
                val count = part.vertices.size / 6
                if (part.tool || !toolOnly) {
                    vec("col", linear(part.look.rgb))
                    GLES30.glUniform1f(at("rough"), part.look.roughness.toFloat())
                    GLES30.glUniform1f(at("metal"), part.look.metal.toFloat())
                    GLES30.glUniform1f(at("kind"), part.finish.toFloat())
                    GLES30.glUniform1f(at("tool"), if (part.tool) 1f else 0f)
                    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, first, count)
                }
                first += count
            }
            GLES30.glBindFramebuffer(GLES30.GL_READ_FRAMEBUFFER, frames[0])
            GLES30.glBindFramebuffer(GLES30.GL_DRAW_FRAMEBUFFER, frames[1])
            GLES30.glBlitFramebuffer(0, 0, width, height, 0, 0, width, height, GLES30.GL_COLOR_BUFFER_BIT, GLES30.GL_NEAREST)
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, frames[1])
            val pixels = ByteBuffer.allocateDirect(width * height * 4).order(ByteOrder.nativeOrder())
            GLES30.glReadPixels(0, 0, width, height, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels)
            val error = GLES30.glGetError()
            check(error == GLES30.GL_NO_ERROR) { "OpenGL error $error" }
            return Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { copyPixelsFromBuffer(pixels) }
        } finally {
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
            GLES30.glDeleteFramebuffers(2, frames, 0)
            GLES30.glDeleteRenderbuffers(3, buffers, 0)
        }
    }

    fun release() {
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        EGL14.eglDestroySurface(display, surface)
        EGL14.eglDestroyContext(display, context)
    }

    private fun at(name: String) = GLES30.glGetUniformLocation(program, name)
    private fun vec(name: String, v: DoubleArray) = GLES30.glUniform3f(at(name), v[0].toFloat(), v[1].toFloat(), v[2].toFloat())
    private fun linear(rgb: Int) = DoubleArray(3) { (((rgb shr (16 - 8 * it)) and 255) / 255.0).pow(2.2) }
}

private const val VERTEX = """#version 300 es
in vec3 p; in vec3 n; uniform mat4 vp; out vec3 wp; out vec3 wn; out vec3 op;
void main(){ op=p; wp=p; wn=n; gl_Position=vp*vec4(p,1.); }"""

/** Polished-metal shading in a softly lit booth, with machining marks per surface; as on the website. */
private const val FRAGMENT = """#version 300 es
precision highp float; in vec3 wp; in vec3 wn; in vec3 op; out vec4 o;
uniform vec3 eye, col, marks, shadow, sky, ground; uniform float rough, metal, kind, tool, day; 
float slab(vec3 r, vec3 d, vec3 u, vec2 s, float b){ float k=dot(r,d); if(k<=0.) return 0.; vec3 v=cross(d,u); vec2 q=vec2(dot(r,v),dot(r,u))/k; vec2 e=smoothstep(s+b,s-b,abs(q)); return e.x*e.y; }
vec3 env(vec3 r, float b){
  vec3 c=mix(ground,sky,smoothstep(-.55-b,.65+b,r.z));
  c+=vec3(1.,.985,.95)*2.6*slab(r,normalize(vec3(-.55,-.45,.75)),normalize(vec3(.5,.35,.6)),vec2(.42,.8),.06+b);
  c+=vec3(.9,.96,1.)*1.7*slab(r,normalize(vec3(.95,-.3,.28)),normalize(vec3(-.2,.0,1.)),vec2(.16,1.1),.05+b);
  c+=vec3(1.)*.75*slab(r,normalize(vec3(-.95,.2,.2)),normalize(vec3(.2,.0,1.)),vec2(.1,1.),.05+b);
  c+=vec3(.97,1.,.98)*1.05*slab(r,normalize(vec3(.1,.75,.62)),normalize(vec3(0.,.6,.7)),vec2(1.3,.55),.28+b);
  return c; }
float hash(float x){ return fract(sin(x*127.1)*43758.5); }
float line(float x){ float i=floor(x), f=fract(x); return mix(hash(i),hash(i+1.),f*f*(3.-2.*f))-.5; }
void main(){
  vec3 N=normalize(wn), E=normalize(eye-wp); if(dot(N,E)<0.) N=-N; float ro=rough, ao=1.; vec3 base=col;
  if(kind>.5 && kind<1.5){ float a=1.-smoothstep(.2,1.,fwidth(wp.y*60.)); N=normalize(N+vec3(0,line(wp.y*60.)*.10*a+line(wp.y*17.)*.05,0)); ro+=.06; }
  if(kind>1.5 && kind<2.5){ float y=1.-mod(1.-wp.y,marks.y); float s=sqrt(max(.02,1.-y*y)); float x=wp.x*marks.x; float ph=(x-s)*5.5; float a=1.-smoothstep(.25,1.2,fwidth(ph)); vec2 g=vec2(marks.x,y/s); N=normalize(N+vec3(g*sin(ph*6.283)*.13*a/(1.+length(g)*.3),0)); }
  if(kind>2.5 && kind<3.5){ ro+=.03; }
  if(kind>3.5 && kind<4.5){ float h=(wp.x+wp.z)*4.2; float w=fwidth(h); float l=1.-smoothstep(.05,.05+w*1.2,abs(fract(h)-.5)); base*=1.-.42*l*(1.-smoothstep(.3,.9,w)); ro+=.18; }
  if(kind>4.5 && kind<5.5){ float ph=op.x*13.; float a=1.-smoothstep(.25,1.,fwidth(ph)); N=normalize(N+vec3(sin(ph*6.283)*.16*a,0,0)); }
  if(kind>5.5){ float ph=length(op.yz)*20.; float a=1.-smoothstep(.25,1.,fwidth(ph)); vec2 d=normalize(wp.yz+1e-5); N=normalize(N+vec3(0,d*sin(ph*6.283)*.08*a)); }
  vec3 L=normalize(vec3(-.55,-.45,.75)); float sh=1.;
  if(shadow.x>.5 && tool<.5){ vec2 l=normalize(L.xy), c=-wp.xy; float t=dot(c,l); float d=abs(c.x*l.y-c.y*l.x); float z=wp.z+t*L.z/length(L.xy); if(t>0.) sh=1.-(1.-smoothstep(.7,1.3+t*.05,d))*smoothstep(shadow.y-.3,shadow.y+.3,z)*(1.-smoothstep(4.,9.,t)); ao*=mix(.42,1.,smoothstep(0.,.75,length(wp.xy)-1.+max(0.,wp.z)*.2)); }
  if(tool>.5 && shadow.x>.5) ao*=mix(.6,1.,smoothstep(0.,1.4,wp.z));
  vec3 r=normalize(reflect(-E,N)+(tool>.5?vec3(0):wp*vec3(.07,.07,.02))); float f=pow(1.-max(dot(N,E),0.),5.); vec3 F=mix(vec3(.05),base,metal); F+=(1.-F)*f*(1.-ro)*.7;
  vec3 spec=env(r,ro*.9)*F; spec=mix(spec, spec*.55+base*env(N,.9)*.35*metal, ro); 
  vec3 diff=base*(env(N,.95)*.55+max(dot(N,L),0.)*.8*sh)*(1.-metal*.86);
  vec3 c=(spec*mix(.5,1.,sh)+diff)*ao; c=c*mix(1.32,1.12,tool); c=c/(1.+max(max(c.r,c.g),c.b)*.28); o=vec4(pow(c,vec3(1./2.2)),1.); }"""
