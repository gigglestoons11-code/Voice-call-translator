import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
  Platform,
  Share,
  ScrollView,
  PermissionsAndroid,
} from 'react-native';
import * as Speech from 'expo-speech';
import Voice from '@react-native-voice/voice';

const DB_URL = 'https://voice-call-translator-b3213-default-rtdb.asia-southeast1.firebasedatabase.app';

const LANGUAGES = [
  { code: 'mr', label: 'Marathi', voice: 'mr-IN' },
  { code: 'hi', label: 'Hindi', voice: 'hi-IN' },
  { code: 'en', label: 'English', voice: 'en-US' },
  { code: 'gu', label: 'Gujarati', voice: 'gu-IN' },
  { code: 'ne', label: 'Nepali', voice: 'ne-NP' },
  { code: 'ta', label: 'Tamil', voice: 'ta-IN' },
  { code: 'te', label: 'Telugu', voice: 'te-IN' },
  { code: 'kn', label: 'Kannada', voice: 'kn-IN' },
  { code: 'bn', label: 'Bengali', voice: 'bn-IN' },
  { code: 'pa', label: 'Punjabi', voice: 'pa-IN' },
  { code: 'ur', label: 'Urdu', voice: 'ur-PK' },
  { code: 'ar', label: 'Arabic', voice: 'ar-SA' },
  { code: 'es', label: 'Spanish', voice: 'es-ES' },
  { code: 'fr', label: 'French', voice: 'fr-FR' },
  { code: 'ja', label: 'Japanese', voice: 'ja-JP' },
];

const getLangObj = (code) => LANGUAGES.find((l) => l.code === code) || LANGUAGES[2];

export default function App() {
  const [myPhone, setMyPhone] = useState('');
  const [myLang, setMyLang] = useState('mr');
  const [isRegistered, setIsRegistered] = useState(false);

  const [screen, setScreen] = useState('contacts');
  const [contacts, setContacts] = useState([
    { id: '1', name: 'अजय (Ajay)', phone: '9876543210', lang: 'en' },
    { id: '2', name: 'राहुल (Rahul)', phone: '9123456789', lang: 'hi' },
  ]);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newLang, setNewLang] = useState('en');

  const [activeContact, setActiveContact] = useState(null);
  const [callRoomId, setCallRoomId] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [statusText, setStatusText] = useState('कॉल जोडला जात आहे...');
  const [lastSpoken, setLastSpoken] = useState('');
  const [lastTranslated, setLastTranslated] = useState('');
  const [showText, setShowText] = useState(true);

  const isCallActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const lastProcessedMsgIdRef = useRef(null);
  const callRoomIdRef = useRef(null);
  const myPhoneRef = useRef('');
  const myLangRef = useRef('mr');

  useEffect(() => {
    callRoomIdRef.current = callRoomId;
    myPhoneRef.current = myPhone;
    myLangRef.current = myLang;
  }, [callRoomId, myPhone, myLang]);

  // अँड्रॉइड माइक परवानगी घेणे
  const requestMicPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      } catch (err) {}
    }
  };

  // Android Native Voice Events सेटअप
  useEffect(() => {
    Voice.onSpeechResults = async (e) => {
      const spoken = e.value && e.value[0];
      if (!spoken || !spoken.trim() || !callRoomIdRef.current) return;

      setLastSpoken(`तुम्ही: ${spoken}`);
      setStatusText('📤 पाठवले...');

      await fetch(`${DB_URL}/rooms/${callRoomIdRef.current}/latestMsg.json`, {
        method: 'PUT',
        body: JSON.stringify({
          id: Date.now().toString(),
          sender: myPhoneRef.current,
          senderLang: myLangRef.current,
          text: spoken,
        }),
      });
    };

    Voice.onSpeechEnd = () => {
      if (isCallActiveRef.current && !isMutedRef.current) {
        setTimeout(() => startNativeListening(), 400);
      }
    };

    Voice.onSpeechError = () => {
      if (isCallActiveRef.current && !isMutedRef.current) {
        setTimeout(() => startNativeListening(), 800);
      }
    };

    return () => {
      Voice.destroy().then(Voice.removeAllListeners);
    };
  }, []);

  const startNativeListening = async () => {
    if (!isCallActiveRef.current || isMutedRef.current) return;
    try {
      await Voice.stop();
      await Voice.start(getLangObj(myLangRef.current).voice);
      setStatusText(`🟢 कॉल सुरू आहे • ${getLangObj(myLangRef.current).label} मध्ये बोला...`);
    } catch (e) {}
  };

  const registerUser = async () => {
    const cleanPhone = myPhone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      alert('कृपया १० अंकी मोबाईल नंबर टाका');
      return;
    }
    await requestMicPermission();
    setMyPhone(cleanPhone);
    await fetch(`${DB_URL}/users/${cleanPhone}.json`, {
      method: 'PUT',
      body: JSON.stringify({ phone: cleanPhone, lang: myLang, online: true }),
    });
    setIsRegistered(true);
  };

  useEffect(() => {
    if (!isRegistered || !myPhone) return;
    const interval = setInterval(async () => {
      if (isCallActiveRef.current) return;
      try {
        const res = await fetch(`${DB_URL}/calls/${myPhone}.json`);
        const data = await res.json();
        if (data && data.status === 'ringing') {
          setIncomingCall(data);
        } else {
          setIncomingCall(null);
        }
      } catch (e) {}
    }, 2000);
    return () => clearInterval(interval);
  }, [isRegistered, myPhone]);

  useEffect(() => {
    if (screen !== 'call' || !callRoomId) return;
    const interval = setInterval(async () => {
      try {
        const statusRes = await fetch(`${DB_URL}/rooms/${callRoomId}/status.json`);
        const roomStatus = await statusRes.json();
        if (roomStatus === 'ended') {
          endCallLocal();
          return;
        }

        const msgRes = await fetch(`${DB_URL}/rooms/${callRoomId}/latestMsg.json`);
        const msg = await msgRes.json();
        if (msg && msg.id !== lastProcessedMsgIdRef.current && msg.sender !== myPhone) {
          lastProcessedMsgIdRef.current = msg.id;
          translateAndSpeakIncoming(msg.text, msg.senderLang);
        }
      } catch (e) {}
    }, 1500);
    return () => clearInterval(interval);
  }, [screen, callRoomId, myLang]);

  const translateAndSpeakIncoming = async (text, senderLang) => {
    setStatusText('🔄 भाषांतर होत आहे...');
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        text
      )}&langpair=${senderLang}|${myLang}`;
      const res = await fetch(url);
      const data = await res.json();
      const translated = data.responseData?.translatedText || text;

      setLastSpoken(`समोरची व्यक्ती: ${text}`);
      setLastTranslated(`तुमच्या भाषेत (${getLangObj(myLang).label}): ${translated}`);
      setStatusText('🔊 ऐकत आहे...');

      Speech.stop();
      Speech.speak(translated, {
        language: getLangObj(myLang).voice,
        rate: 0.95,
        onDone: () => {
          if (isCallActiveRef.current && !isMutedRef.current) {
            startNativeListening();
          }
        },
        onError: () => {
          if (isCallActiveRef.current && !isMutedRef.current) {
            startNativeListening();
          }
        },
      });
    } catch (e) {}
  };

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (isMuted) {
      Voice.stop();
      setStatusText('🔇 माइक म्युट आहे');
    } else if (!isMuted && isCallActiveRef.current) {
      startNativeListening();
    }
  }, [isMuted]);

  const initiateDirectCall = async (contact) => {
    const targetPhone = contact.phone.replace(/\D/g, '');
    const roomId = `${myPhone}_${targetPhone}_${Date.now()}`;

    setActiveContact(contact);
    setCallRoomId(roomId);
    setLastSpoken('');
    setLastTranslated('');
    setIsMuted(false);
    isMutedRef.current = false;
    isCallActiveRef.current = true;
    setStatusText('🔔 रिंग वाजत आहे...');
    setScreen('call');

    await fetch(`${DB_URL}/rooms/${roomId}.json`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'active' }),
    });

    await fetch(`${DB_URL}/calls/${targetPhone}.json`, {
      method: 'PUT',
      body: JSON.stringify({
        status: 'ringing',
        callerPhone: myPhone,
        callerLang: myLang,
        roomId: roomId,
      }),
    });

    setTimeout(() => startNativeListening(), 600);
  };

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    const { callerPhone, callerLang, roomId } = incomingCall;

    await fetch(`${DB_URL}/calls/${myPhone}.json`, { method: 'DELETE' });

    setActiveContact({
      name: callerPhone,
      phone: callerPhone,
      lang: callerLang,
    });
    setCallRoomId(roomId);
    setIncomingCall(null);
    setIsMuted(false);
    isMutedRef.current = false;
    isCallActiveRef.current = true;
    setScreen('call');

    setTimeout(() => startNativeListening(), 600);
  };

  const endCall = async () => {
    if (callRoomId) {
      await fetch(`${DB_URL}/rooms/${callRoomId}/status.json`, {
        method: 'PUT',
        body: JSON.stringify('ended'),
      });
    }
    if (activeContact) {
      const targetPhone = activeContact.phone.replace(/\D/g, '');
      await fetch(`${DB_URL}/calls/${targetPhone}.json`, { method: 'DELETE' });
    }
    endCallLocal();
  };

  const endCallLocal = () => {
    isCallActiveRef.current = false;
    Voice.stop();
    Speech.stop();
    setCallRoomId(null);
    setScreen('contacts');
  };

  const shareAppLink = async () => {
    const msg = `माझ्याशी लाईव्ह व्हॉइस ट्रान्सलेशन कॉलवर बोलण्यासाठी Voice Call Translator ॲप इन्स्टॉल करा आणि तुमचा नंबर टाका.`;
    Share.share({ message: msg });
  };

  const saveContact = () => {
    if (!newName.trim() || !newPhone.trim()) return;
    setContacts([
      ...contacts,
      { id: Date.now().toString(), name: newName, phone: newPhone, lang: newLang },
    ]);
    setNewName('');
    setNewPhone('');
    setScreen('contacts');
  };

  const renderLanguagePicker = (selectedCode, onSelect) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.langScroll}>
      {LANGUAGES.map((item) => (
        <TouchableOpacity
          key={item.code}
          style={[styles.pill, selectedCode === item.code && styles.pillActive]}
          onPress={() => onSelect(item.code)}
        >
          <Text style={{ color: selectedCode === item.code ? '#fff' : '#333', fontWeight: '600' }}>
            {item.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  if (!isRegistered) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>📱 तुमचा नंबर आणि भाषा</Text>
        <Text style={styles.subText}>
          तुम्ही कोणत्या भाषेत बोलणार आहात ती भाषा आणि तुमचा मोबाईल नंबर निवडा:
        </Text>
        <TextInput
          style={styles.input}
          placeholder="तुमचा १० अंकी नंबर"
          keyboardType="phone-pad"
          maxLength={10}
          value={myPhone}
          onChangeText={setMyPhone}
        />
        <Text style={styles.label}>तुमची भाषा निवडा (स्क्रोल करा):</Text>
        {renderLanguagePicker(myLang, setMyLang)}

        <TouchableOpacity style={styles.primaryBtn} onPress={registerUser}>
          <Text style={styles.btnText}>सुरू करा ➡️</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (incomingCall) {
    return (
      <SafeAreaView style={styles.callContainer}>
        <View style={styles.callTop}>
          <Text style={styles.statusBadge}>📲 इनकमिंग कॉल ({getLangObj(incomingCall.callerLang).label})</Text>
          <Text style={styles.callName}>{incomingCall.callerPhone}</Text>
        </View>
        <View style={styles.bottomControls}>
          <TouchableOpacity
            style={[styles.endCallCircle, { backgroundColor: '#2e7d32' }]}
            onPress={acceptIncomingCall}
          >
            <Text style={styles.endIcon}>📞</Text>
            <Text style={styles.muteLabel}>उचला</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.endCallCircle}
            onPress={async () => {
              await fetch(`${DB_URL}/calls/${myPhone}.json`, { method: 'DELETE' });
              setIncomingCall(null);
            }}
          >
            <Text style={styles.endIcon}>📵</Text>
            <Text style={styles.muteLabel}>कट करा</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (screen === 'add') {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>नवीन कॉन्टॅक्ट</Text>
        <TextInput style={styles.input} placeholder="नाव" value={newName} onChangeText={setNewName} />
        <TextInput
          style={styles.input}
          placeholder="१० अंकी मोबाईल नंबर"
          keyboardType="phone-pad"
          maxLength={10}
          value={newPhone}
          onChangeText={setNewPhone}
        />
        <Text style={styles.label}>समोरच्याची भाषा निवडा (स्क्रोल करा):</Text>
        {renderLanguagePicker(newLang, setNewLang)}

        <TouchableOpacity style={styles.primaryBtn} onPress={saveContact}>
          <Text style={styles.btnText}>सेव्ह करा</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelBtn} onPress={() => setScreen('contacts')}>
          <Text style={{ color: '#666' }}>रद्द करा</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (screen === 'call' && activeContact) {
    return (
      <SafeAreaView style={styles.callContainer}>
        <View style={styles.callTop}>
          <Text style={styles.statusBadge}>{statusText}</Text>
          <Text style={styles.callName}>{activeContact.name}</Text>
          <Text style={styles.callNumber}>
            {getLangObj(myLang).label} 🔄 {getLangObj(activeContact.lang).label}
          </Text>
          <TouchableOpacity style={styles.sharePill} onPress={shareAppLink}>
            <Text style={{ color: '#90caf9', fontSize: 12 }}>🔗 ॲप शेअर करा</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.captionArea}>
          <TouchableOpacity onPress={() => setShowText(!showText)}>
            <Text style={styles.toggleText}>{showText ? '👁️ टेक्स्ट लपवा' : '👁️ टेक्स्ट दाखवा'}</Text>
          </TouchableOpacity>
          {showText && (lastSpoken !== '' || lastTranslated !== '') && (
            <View style={styles.captionCard}>
              <Text style={styles.origText}>{lastSpoken}</Text>
              <Text style={styles.transText}>{lastTranslated}</Text>
            </View>
          )}
        </View>

        <View style={styles.bottomControls}>
          <TouchableOpacity
            style={[styles.muteBtn, isMuted && styles.muteBtnActive]}
            onPress={() => setIsMuted(!isMuted)}
          >
            <Text style={styles.muteIcon}>{isMuted ? '🔇' : '🎙️'}</Text>
            <Text style={styles.muteLabel}>{isMuted ? 'Unmute' : 'Mute'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.endCallCircle} onPress={endCall}>
            <Text style={styles.endIcon}>📵</Text>
            <Text style={styles.muteLabel}>बंद करा</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>📞 कॉन्टॅक्ट्स</Text>
          <Text style={{ fontSize: 12, color: '#2e7d32' }}>
            {myPhone} • भाषा: {getLangObj(myLang).label}
          </Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => setScreen('add')}>
          <Text style={styles.btnText}>+ नवीन</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={contacts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.contactItem} onPress={() => initiateDirectCall(item)}>
            <View>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.sub}>
                {item.phone} • {getLangObj(item.lang).label}
              </Text>
            </View>
            <View style={styles.greenCircle}>
              <Text style={{ color: '#fff', fontSize: 16 }}>📞</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 20, paddingTop: 35 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 22, fontWeight: 'bold', color: '#111' },
  subText: { fontSize: 14, color: '#555', marginVertical: 10 },
  label: { fontWeight: 'bold', marginBottom: 8, color: '#333', fontSize: 14 },
  addBtn: { backgroundColor: '#1976d2', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  contactItem: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
  },
  name: { fontSize: 17, fontWeight: '600', color: '#222' },
  sub: { fontSize: 13, color: '#777', marginTop: 2 },
  greenCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#2e7d32', justifyContent: 'center', alignItems: 'center' },
  input: { borderBottomWidth: 1, borderBottomColor: '#ccc', paddingVertical: 12, fontSize: 16, marginBottom: 18 },
  langScroll: { maxHeight: 45, marginBottom: 22 },
  pill: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#f0f0f0', marginRight: 8, height: 38, justifyContent: 'center' },
  pillActive: { backgroundColor: '#1976d2' },
  primaryBtn: { backgroundColor: '#1976d2', padding: 14, borderRadius: 12, alignItems: 'center' },
  cancelBtn: { padding: 14, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  callContainer: { flex: 1, backgroundColor: '#121212', justifyContent: 'space-between', padding: 20, paddingTop: 40 },
  callTop: { alignItems: 'center' },
  statusBadge: { color: '#81c784', backgroundColor: '#1e1e1e', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, fontSize: 13, marginBottom: 12 },
  callName: { color: '#fff', fontSize: 28, fontWeight: 'bold' },
  callNumber: { color: '#999', fontSize: 14, marginTop: 4 },
  sharePill: { marginTop: 10, backgroundColor: '#1e293b', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  captionArea: { alignItems: 'center' },
  toggleText: { color: '#aaa', fontSize: 12, marginBottom: 8 },
  captionCard: { backgroundColor: '#1e1e1e', padding: 14, borderRadius: 12, width: '100%' },
  origText: { color: '#bbb', fontSize: 13, marginBottom: 4 },
  transText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  bottomControls: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', marginBottom: 20 },
  muteBtn: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#2c2c2c', justifyContent: 'center', alignItems: 'center' },
  muteBtnActive: { backgroundColor: '#f57c00' },
  endCallCircle: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#d32f2f', justifyContent: 'center', alignItems: 'center' },
  muteIcon: { fontSize: 24 },
  endIcon: { fontSize: 24 },
  muteLabel: { color: '#fff', fontSize: 11, marginTop: 3, fontWeight: '600' },
});
