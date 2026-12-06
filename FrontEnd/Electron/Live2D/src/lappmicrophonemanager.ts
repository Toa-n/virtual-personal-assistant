/**
 * Copyright(c) Live2D Inc. All rights reserved.
 *
 * Use of this source code is governed by the Live2D Open Software license
 * that can be found at https://www.live2d.com/eula/live2d-open-software-license-agreement_en.html.
 */

import { LAppPal } from './lapppal';

/**
 * マイクロフォンからの音声入力を管理するクラス
 * リアルタイムでRMS値を計算してリップシンクに使用する
 */
export class LAppMicrophoneManager {
  private _mediaStream: MediaStream | null = null;
  private _audioContext: AudioContext | null = null;
  private _analyser: AnalyserNode | null = null;
  private _microphone: MediaStreamAudioSourceNode | null = null;
  private _dataArray: Uint8Array | null = null;
  private _isInitialized: boolean = false;
  private _rmsValue: number = 0.0;

  /**
   * マイクロフォンアクセスを初期化
   */
  public async initialize(): Promise<boolean> {
    try {
      // マイクロフォンへのアクセスを要求
      this._mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      // AudioContextを作成
      this._audioContext = new AudioContext();
      
      // AnalyserNodeを作成
      this._analyser = this._audioContext.createAnalyser();
      this._analyser.fftSize = 256;
      this._analyser.smoothingTimeConstant = 0.8;

      // マイクロフォンをAnalyserに接続
      this._microphone = this._audioContext.createMediaStreamSource(this._mediaStream);
      this._microphone.connect(this._analyser);

      // 分析用データ配列を初期化
      this._dataArray = new Uint8Array(this._analyser.frequencyBinCount);

      this._isInitialized = true;
      LAppPal.printMessage('Microphone initialized successfully');
      
      return true;
    } catch (error) {
      LAppPal.printMessage(`Failed to initialize microphone: ${error}`);
      return false;
    }
  }

  /**
   * マイクロフォンを停止してリソースを解放
   */
  public stop(): void {
    if (this._mediaStream) {
      this._mediaStream.getTracks().forEach(track => track.stop());
      this._mediaStream = null;
    }

    if (this._audioContext) {
      this._audioContext.close();
      this._audioContext = null;
    }

    this._analyser = null;
    this._microphone = null;
    this._dataArray = null;
    this._isInitialized = false;
    this._rmsValue = 0.0;

    LAppPal.printMessage('Microphone stopped');
  }

  /**
   * 音声データを更新してRMS値を計算
   */
  public update(): void {
    if (!this._isInitialized || !this._analyser || !this._dataArray) {
      return;
    }

    // 周波数データを取得
    this._analyser.getByteFrequencyData(this._dataArray);

    // RMS値を計算
    let sum = 0;
    for (let i = 0; i < this._dataArray.length; i++) {
      const amplitude = this._dataArray[i] / 255.0; // 0-1の範囲に正規化
      sum += amplitude * amplitude;
    }

    this._rmsValue = Math.sqrt(sum / this._dataArray.length);

    // リップシンク用に調整 (0-1の範囲でより敏感に)
    this._rmsValue = Math.min(this._rmsValue * 3.0, 1.0);
  }

  /**
   * 現在のRMS値を取得
   * @returns RMS値 (0.0-1.0)
   */
  public getRms(): number {
    return this._rmsValue;
  }

  /**
   * 初期化状態を取得
   * @returns 初期化済みかどうか
   */
  public isInitialized(): boolean {
    return this._isInitialized;
  }

  /**
   * マイクロフォンがミュート状態かどうか
   * @returns ミュート状態
   */
  public isMuted(): boolean {
    if (!this._mediaStream) return true;
    
    const audioTracks = this._mediaStream.getAudioTracks();
    return audioTracks.length === 0 || !audioTracks[0].enabled;
  }

  /**
   * マイクロフォンをミュート/ミュート解除
   * @param muted ミュート状態
   */
  public setMuted(muted: boolean): void {
    if (!this._mediaStream) return;

    const audioTracks = this._mediaStream.getAudioTracks();
    audioTracks.forEach(track => {
      track.enabled = !muted;
    });
  }
}