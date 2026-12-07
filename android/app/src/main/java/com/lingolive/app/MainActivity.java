package com.lingolive.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LingoAudioPlugin.class);
        registerPlugin(LingoSecureStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
