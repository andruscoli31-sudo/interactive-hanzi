// Una sola app con due icone: ogni icona apre la sua sezione, nella stessa pagina e con gli stessi dati.
package app.hanzi.insieme;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    private static final String ORIGINE = "https://localhost";
    private static final String STUDIO = "/hanzi-studio/";
    private static final String INTERACTIVE = "/interactive-hanzi/";

    private boolean avviata = false;

    @Override
    public void onCreate(Bundle stato) {
        String dove = destinazione(getIntent());
        // Un solo caricamento, già sulla sezione giusta: niente pagina vuota nella cronologia.
        config = new CapConfig.Builder(this)
            .setStartPath(primaPagina(dove == null ? STUDIO : dove))
            .setBackgroundColor(String.format("#%06X", getColor(R.color.carta) & 0xFFFFFF))
            .create();
        super.onCreate(stato);
        bridge.setWebViewClient(new DueApp(bridge));
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (bridge.getWebView().canGoBack()) bridge.getWebView().goBack();
                    else moveTaskToBack(true);
                }
            }
        );
        avviata = true;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Capacitor lo chiama anche durante l'avvio, quando la pagina giusta sta già arrivando.
        if (!avviata) return;
        String dove = destinazione(intent);
        if (dove == null) return;
        // Toccando l'icona della sezione già aperta si resta dove si era.
        String ora = bridge.getWebView().getUrl();
        boolean stessa = ora != null && ora.startsWith(ORIGINE + dove);
        if (!stessa) bridge.getWebView().loadUrl(ORIGINE + dove);
    }

    /**
     * La prima richiesta può partire prima che DueApp sia al suo posto: si apre quindi un file che esiste davvero
     * e nativo.js rimette subito l'indirizzo giusto, prima che l'app lo legga.
     */
    private static String primaPagina(String dove) {
        String base = dove.startsWith(INTERACTIVE) ? INTERACTIVE : STUDIO;
        return base + "index.html?_vai=" + Uri.encode(dove);
    }

    /** Percorso da aprire per questo avvio; null = il ritorno dall'accesso, che resta sulla pagina aperta. */
    private static String destinazione(Intent intent) {
        if (intent == null || Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            // «Condividi → Interactive Hanzi»: stessi campi della PWA (titolo, testo).
            Uri.Builder u = new Uri.Builder().path(INTERACTIVE + "aggiungi");
            String testo = intent.getStringExtra(Intent.EXTRA_TEXT);
            String titolo = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (testo != null) u.appendQueryParameter("testo", testo);
            if (titolo != null) u.appendQueryParameter("titolo", titolo);
            return u.build().toString();
        }
        String nome = intent.getComponent() == null ? "" : intent.getComponent().getClassName();
        return nome.endsWith(".Interactive") ? INTERACTIVE : STUDIO;
    }

    /** Come il 404.html di GitHub Pages: una rotta senza file dà la pagina iniziale della sua sezione. */
    private static class DueApp extends BridgeWebViewClient {

        DueApp(Bridge bridge) {
            super(bridge);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView vista, WebResourceRequest r) {
            Uri u = r.getUrl();
            String p = u.getPath();
            if (r.isForMainFrame() && p != null && "localhost".equals(u.getHost())) {
                for (String base : new String[] { STUDIO, INTERACTIVE }) {
                    if (p.startsWith(base) || (p + "/").equals(base)) {
                        return super.shouldInterceptRequest(
                            vista,
                            new Pagina(r, Uri.parse(ORIGINE + base + "index.html"))
                        );
                    }
                }
            }
            return super.shouldInterceptRequest(vista, r);
        }
    }

    /** La stessa richiesta con un altro indirizzo. */
    private record Pagina(WebResourceRequest r, Uri uri) implements WebResourceRequest {
        @Override
        public Uri getUrl() {
            return uri;
        }

        @Override
        public boolean isForMainFrame() {
            return r.isForMainFrame();
        }

        @Override
        public boolean isRedirect() {
            return r.isRedirect();
        }

        @Override
        public boolean hasGesture() {
            return r.hasGesture();
        }

        @Override
        public String getMethod() {
            return r.getMethod();
        }

        @Override
        public Map<String, String> getRequestHeaders() {
            return r.getRequestHeaders();
        }
    }
}
