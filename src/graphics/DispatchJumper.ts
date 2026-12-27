import * as T from 'three';
import {JumpBody} from './JumpBody';
import {JumpWing} from './JumpWing';

/** Pose the flight rig once. Only its parent moves in the lobby orbit. */
export class DispatchJumper extends T.Group {
  private readonly body=new JumpBody();
  private readonly wing=new JumpWing();

  constructor(){
    super();
    this.name='Dispatch · Ram-air jumper';
    this.body.update(1,.12,0,0,false);
    this.wing.update(1,.12,0,0,false,this.body.gripLeft,this.body.gripRight);
    this.body.root.position.y=this.wing.root.position.y=-3.72;
    this.add(this.body.root,this.wing.root);
  }

  dispose(){
    this.removeFromParent();
    this.body.dispose();
    this.wing.dispose();
  }
}
